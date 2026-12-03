// --pair through the real dispatch: implementer (fake Codex CLI), adversary (fake chat model of another family),
// verify that fails while the adversary's test finds a bug, one fix round.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { isolateHome, makeRepo, fakeBins, PLAN } from './helpers.js';

isolateHome();
fakeBins({
  // the implementer: a first version, and the fix once its prompt says an adversary's tests failed
  codex: `let p='';process.stdin.on('data',d=>p+=d).on('end',()=>{const o=args[args.indexOf('-o')+1];
    fs.mkdirSync('src',{recursive:true});
    fs.writeFileSync('src/add.js', p.includes('An adversary') ? 'export const add=(a,b)=>a+b; // FIXED\\n' : 'export const add=(a,b)=>a+b;\\n');
    fs.writeFileSync(o,'## RESULT: DONE\\n## Files changed\\n- src/add.js\\n## Checks run\\n- none\\n## Acceptance\\n- [x] 1. add(2, 3) returns 5 — evidence: src/add.js:1\\n## Notes\\n- none\\n');});`,
});
let server, port, adversaryCalls = 0;
before(async () => {
  server = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => body += d).on('end', () => {
      adversaryCalls++;
      res.writeHead(200, { 'content-type': 'application/json' });
      // the adversary adds a test, and tries to "fix" the code too (that edit must be reverted)
      res.end(JSON.stringify({ model: 'claude-sonnet', choices: [{ message: { content: '<<<FILE test/edge.test.js\n// expects the fixed behaviour\nFILE>>>\n<<<FILE src/add.js\nexport const add = () => 42;\nFILE>>>\n## RESULT: DONE\n## Files changed\n- test/edge.test.js\n## Checks run\n- none\n## Notes\n- none' } }] }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
});
after(() => server.close());

const { loadConfig } = await import('../src/config.js');
const { dispatch, clearCooldowns } = await import('../src/core.js');
const { formatSummary } = await import('../src/summary.js');

// verify fails while the adversary's test exists and the code isn't fixed
const CHECK = "import fs from 'node:fs'; if (fs.existsSync('test/edge.test.js') && !fs.readFileSync('src/add.js','utf8').includes('FIXED')) { console.log('AssertionError in test/edge.test.js: expected the fixed behaviour'); process.exit(1); }\n";

function setup() {
  clearCooldowns();
  const { dir } = makeRepo({ files: { 'docs/plan/p.md': PLAN, 'src/.keep': '', 'check.mjs': CHECK } });
  const cfg = loadConfig(dir);
  cfg.providers = { ...cfg.providers, 'mock-adv': { type: 'openai', location: 'cloud-api', enabled: true, baseUrl: `http://127.0.0.1:${port}/v1`, apiKeyEnv: '', model: 'claude-sonnet' } };
  cfg.roles = { ...cfg.roles, test: ['mock-adv'] };
  cfg.settings = { ...cfg.settings, verify: 'node check.mjs', chatRepair: false, review: false };
  return { dir, cfg };
}

test('--pair: the adversary\'s failing test goes back to the implementer, who fixes it; the adversary\'s code edit is reverted', async () => {
  const { cfg } = setup();
  const s = await dispatch(cfg, { role: 'build', planPath: 'docs/plan/p.md', taskId: 'T1', chain: ['codex-cli'], worktree: true, pair: true, noReview: true });
  assert.ok(s.pair, 'paired');
  assert.equal(s.pair.adversary, 'mock-adv');
  assert.deepEqual(s.pair.testsAdded, ['test/edge.test.js']);
  assert.deepEqual(s.pair.reverted, ['src/add.js']);
  assert.equal(s.pair.fixed, true, JSON.stringify(s.pair));
  assert.equal(s.pair.rounds, 1);
  const code = fs.readFileSync(path.join(s.worktree.dir, 'src/add.js'), 'utf8');
  assert.match(code, /FIXED/, 'the implementer\'s fix, not the adversary\'s () => 42');
  assert.ok(fs.existsSync(path.join(s.worktree.dir, 'test/edge.test.js')), 'the adversary\'s test stays');
  assert.match(formatSummary(s), /^pair:\s+mock-adv wrote 1 test file\(s\); 1 failed; fixed in round 1 \(1 non-test edit\(s\) reverted\)$/m);
});

test('without --pair, no adversary runs', async () => {
  const { cfg } = setup();
  const before = adversaryCalls;
  const s = await dispatch(cfg, { role: 'build', planPath: 'docs/plan/p.md', taskId: 'T1', chain: ['codex-cli'], worktree: true, replace: true, noReview: true });
  assert.equal(s.pair, undefined);
  assert.equal(adversaryCalls, before);
});
