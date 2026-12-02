// Stall restart: a CLI worker that stops printing (idle) is restarted once with the same provider, model, account
// and prompt before moving on; total timeouts, quota, cancelled runs and chat providers are never restarted.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { isolateHome, makeRepo, fakeBins, tmpdir } from './helpers.js';

isolateHome();
const { dispatch, clearCooldowns } = await import('../src/core.js');
const { loadConfig } = await import('../src/config.js');

// fakeBins prepends to PATH; call once with distinct binary names so tests stay independent.
fakeBins({
  // 1st call: writes a partial file, emits one event, then goes silent. 2nd call: checks clean tree and answers.
  'cli-idle-then-ok': `
    const f = process.env.STALL_STATE;
    const st = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : { calls: [] };
    let prompt = '';
    process.stdin.on('data', (d) => { prompt += d; }).on('end', () => {
      const n = st.calls.length + 1;
      st.calls.push({ n, args, prompt, hasPartial: fs.existsSync('src/partial.js') });
      fs.writeFileSync(f, JSON.stringify(st));
      if (n === 1) {
        fs.mkdirSync('src', { recursive: true });
        fs.writeFileSync('src/partial.js', 'half');
        console.log(JSON.stringify({ type: 'turn.started' }));
        setTimeout(() => {}, 60000);
        return;
      }
      fs.mkdirSync('src', { recursive: true });
      fs.writeFileSync('src/ok.js', 'export const ok = true;\\n');
      fs.writeFileSync(args[args.indexOf('-o') + 1], '## RESULT: DONE\\n## Files changed\\n- src/ok.js\\n## Checks run\\n- none\\n## Notes\\n- done\\n');
    });
  `,
  // Always goes silent after printing one event.
  'cli-always-idle': `
    const f = process.env.STALL_ALWAYS_IDLE;
    const count = Number(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : 0) + 1;
    fs.writeFileSync(f, String(count));
    process.stdin.resume();
    console.log(JSON.stringify({ type: 'turn.started' }));
    setTimeout(() => {}, 60000);
  `,
  // Prints steadily until the total time limit stops it.
  'cli-total-timeout': `
    const f = process.env.STALL_TIMEOUT_CALLS;
    const count = Number(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : 0) + 1;
    fs.writeFileSync(f, String(count));
    process.stdin.resume();
    setInterval(() => console.log(JSON.stringify({ type: 'turn.started' })), 150);
  `,
  // Fails immediately with quota.
  'cli-quota': `
    const f = process.env.STALL_QUOTA_CALLS;
    const count = Number(fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : 0) + 1;
    fs.writeFileSync(f, String(count));
    console.error('Error: RESOURCE_EXHAUSTED quota exceeded');
    process.exit(1);
  `,
  // Idle on 1st call of m1, quota on 2nd call of m1, answers on m2.
  'cli-idle-then-quota': `
    const f = process.env.STALL_MODEL_CALLS;
    const calls = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
    const mi = args.indexOf('-m');
    const model = mi >= 0 ? args[mi + 1] : '';
    let prompt = '';
    process.stdin.on('data', (d) => { prompt += d; }).on('end', () => {
      calls.push({ model, prompt });
      fs.writeFileSync(f, JSON.stringify(calls));
      if (calls.length === 1) {
        console.log(JSON.stringify({ type: 'turn.started' }));
        setTimeout(() => {}, 60000);
        return;
      }
      if (model === 'm1') {
        console.error('Error: RESOURCE_EXHAUSTED quota exceeded');
        process.exit(1);
      }
      fs.writeFileSync(args[args.indexOf('-o') + 1], '## VERDICT: APPROVE\\nanswer from ' + model + '\\n');
    });
  `,
  // Idle on 1st call for acct1, answers on 2nd call; records CODEX_HOME on each call.
  'cli-acct-idle': `
    const f = process.env.STALL_ACCT_CALLS;
    const calls = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
    const home = process.env.CODEX_HOME || '';
    calls.push({ home });
    fs.writeFileSync(f, JSON.stringify(calls));
    process.stdin.resume();
    if (calls.length === 1) {
      console.log(JSON.stringify({ type: 'turn.started' }));
      setTimeout(() => {}, 60000);
    } else {
      fs.writeFileSync(args[args.indexOf('-o') + 1], '## VERDICT: APPROVE\\nanswer from account\\n');
    }
  `,
  'cli-ok': `
    let p = '';
    process.stdin.on('data', (d) => { p += d; }).on('end', () => {
      fs.writeFileSync(args[args.indexOf('-o') + 1], '## VERDICT: APPROVE\\nall good here, nothing to add\\n');
    });
  `,
});

let chatCalls = 0;
const server = http.createServer((req, res) => {
  chatCalls++;
  // Never respond so the chat request hits its timeout limit.
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
after(() => server.close());

test('a CLI provider idle once and then answering wins on the same provider with retryOf: idle', async () => {
  clearCooldowns();
  const stateFile = path.join(tmpdir(), 'idle-ok.json');
  process.env.STALL_STATE = stateFile;
  const { dir } = makeRepo({ files: { 'src/.keep': '' } });
  const cfg = loadConfig(dir);
  cfg.providers = {
    flaky: { type: 'cli', preset: 'codex', enabled: true, bin: 'cli-idle-then-ok', model: 'm-one', idleTimeoutMin: 0.015 },
    backup: { type: 'cli', preset: 'codex', enabled: true, bin: 'cli-ok' },
  };
  const s = await dispatch(cfg, { role: 'build', task: 'write src/ok.js', chain: ['flaky', 'backup'], noVerify: true });
  assert.equal(s.winner, 'flaky');
  assert.equal(s.model, 'm-one');
  assert.equal(s.attempts.length, 2);
  assert.equal(s.attempts[0].provider, 'flaky');
  assert.equal(s.attempts[0].ok, false);
  assert.match(s.attempts[0].reason, /^idle /);
  assert.equal(s.attempts[0].stashed, true);
  assert.equal(s.attempts[0].retryOf, undefined);
  assert.equal(s.attempts[1].provider, 'flaky');
  assert.equal(s.attempts[1].model, 'm-one');
  assert.equal(s.attempts[1].ok, true);
  assert.equal(s.attempts[1].reason, 'ok');
  assert.equal(s.attempts[1].retryOf, 'idle');
  assert.ok(s.warnings.includes('flaky went silent; restarted it once'));

  const recorded = JSON.parse(fs.readFileSync(stateFile, 'utf8')).calls;
  assert.equal(recorded.length, 2);
  assert.equal(recorded[1].prompt, recorded[0].prompt, 'restart uses the exact same prompt');
  assert.deepEqual(recorded[1].args.slice(0, -2), recorded[0].args.slice(0, -2), 'restart keeps the same model and flags');
  assert.equal(recorded[1].hasPartial, false, 'partial edits from the stalled attempt are stashed before restart');
});

test('a CLI provider idle twice gets 2 attempts and then the next provider runs', async () => {
  clearCooldowns();
  const countFile = path.join(tmpdir(), 'always-idle.txt');
  process.env.STALL_ALWAYS_IDLE = countFile;
  const { dir } = makeRepo();
  const cfg = loadConfig(dir);
  cfg.providers = {
    hang: { type: 'cli', preset: 'codex', enabled: true, bin: 'cli-always-idle', idleTimeoutMin: 0.015 },
    backup: { type: 'cli', preset: 'codex', enabled: true, bin: 'cli-ok' },
  };
  const s = await dispatch(cfg, { role: 'ask', task: 'hello?', chain: ['hang', 'backup'] });
  assert.equal(s.winner, 'backup');
  assert.equal(s.attempts.length, 3);
  assert.equal(s.attempts[0].provider, 'hang');
  assert.equal(s.attempts[0].ok, false);
  assert.match(s.attempts[0].reason, /^idle /);
  assert.equal(s.attempts[0].retryOf, undefined);
  assert.equal(s.attempts[1].provider, 'hang');
  assert.equal(s.attempts[1].ok, false);
  assert.match(s.attempts[1].reason, /^idle /);
  assert.equal(s.attempts[1].retryOf, 'idle');
  assert.equal(s.attempts[2].provider, 'backup');
  assert.equal(s.attempts[2].ok, true);
  assert.equal(s.attempts[2].retryOf, undefined);
  assert.deepEqual(s.warnings.filter((w) => w.includes('went silent; restarted it once')), ['hang went silent; restarted it once']);
  assert.equal(fs.readFileSync(countFile, 'utf8'), '2');
});

test('total timeout, quota, cancelled, and chat providers are never restarted', async () => {
  clearCooldowns();
  const toFile = path.join(tmpdir(), 'to-calls.txt');
  const qFile = path.join(tmpdir(), 'q-calls.txt');
  process.env.STALL_TIMEOUT_CALLS = toFile;
  process.env.STALL_QUOTA_CALLS = qFile;
  const { dir } = makeRepo();
  const cfg = loadConfig(dir);
  cfg.providers = {
    slow: { type: 'cli', preset: 'codex', enabled: true, bin: 'cli-total-timeout', timeoutMin: 0.02, idleTimeoutMin: 0 },
    limited: { type: 'cli', preset: 'codex', enabled: true, bin: 'cli-quota', idleTimeoutMin: 0.015 },
    ok: { type: 'cli', preset: 'codex', enabled: true, bin: 'cli-ok' },
    chatSlow: { type: 'openai', location: 'cloud-api', enabled: true, baseUrl: `http://127.0.0.1:${server.address().port}/v1`, apiKeyEnv: '', model: 'm', timeoutMin: 0.015 },
  };

  // Total time limit: no restart
  const sTimeout = await dispatch(cfg, { role: 'ask', task: 'q1', chain: ['slow', 'ok'] });
  assert.equal(sTimeout.winner, 'ok');
  assert.equal(sTimeout.attempts.length, 2);
  assert.match(sTimeout.attempts[0].reason, /^timeout /);
  assert.equal(fs.readFileSync(toFile, 'utf8'), '1');
  assert.ok(!sTimeout.warnings.some((w) => w.includes('went silent')));

  // Quota: no restart
  const sQuota = await dispatch(cfg, { role: 'ask', task: 'q2', chain: ['limited', 'ok'] });
  assert.equal(sQuota.winner, 'ok');
  assert.equal(sQuota.attempts.length, 2);
  assert.match(sQuota.attempts[0].reason, /^quota/);
  assert.equal(fs.readFileSync(qFile, 'utf8'), '1');
  assert.ok(!sQuota.warnings.some((w) => w.includes('went silent')));

  // Cancelled: no restart
  const countFile = path.join(tmpdir(), 'cancel-idle.txt');
  process.env.STALL_ALWAYS_IDLE = countFile;
  cfg.providers.hang = { type: 'cli', preset: 'codex', enabled: true, bin: 'cli-always-idle', idleTimeoutMin: 0.05 };
  const ac = new AbortController();
  const poll = setInterval(() => { if (fs.existsSync(countFile)) ac.abort(); }, 25);
  let sCancel;
  try {
    sCancel = await dispatch(cfg, { role: 'ask', task: 'q3', chain: ['hang', 'ok'], signal: ac.signal });
  } finally {
    clearInterval(poll);
  }
  assert.equal(sCancel.cancelled, true);
  assert.equal(fs.readFileSync(countFile, 'utf8'), '1');
  assert.ok(!sCancel.warnings.some((w) => w.includes('went silent')));

  // Chat provider timeout: no restart
  chatCalls = 0;
  const sChat = await dispatch(cfg, { role: 'ask', task: 'q4', chain: ['chatSlow', 'ok'] });
  assert.equal(sChat.winner, 'ok');
  assert.equal(chatCalls, 1);
  assert.equal(sChat.attempts[0].reason, 'timeout');
  assert.ok(!sChat.warnings.some((w) => w.includes('went silent')));
});

test('if the restarted run fails with quota, fallback models still run', async () => {
  clearCooldowns();
  const modelFile = path.join(tmpdir(), 'model-calls.json');
  process.env.STALL_MODEL_CALLS = modelFile;
  const { dir } = makeRepo();
  const cfg = loadConfig(dir);
  cfg.providers = {
    agent: { type: 'cli', preset: 'codex', enabled: true, bin: 'cli-idle-then-quota', model: 'm1', fallbackModels: ['m2'], idleTimeoutMin: 0.015 },
  };
  const s = await dispatch(cfg, { role: 'ask', task: 'q5', chain: ['agent'] });
  assert.equal(s.winner, 'agent');
  assert.equal(s.model, 'm2');
  assert.equal(s.attempts.length, 3);
  assert.deepEqual(s.attempts.map((a) => [a.model, a.retryOf || null, a.ok]), [
    ['m1', null, false],
    ['m1', 'idle', false],
    ['m2', null, true],
  ]);
  assert.ok(s.warnings.includes('agent went silent; restarted it once'));
});

test('stall restart keeps the same account before trying the next account', async () => {
  clearCooldowns();
  const acctFile = path.join(tmpdir(), 'acct-calls.json');
  process.env.STALL_ACCT_CALLS = acctFile;
  const prevExp = process.env.CONDUCTOR_AI_EXPERIMENTAL;
  process.env.CONDUCTOR_AI_EXPERIMENTAL = 'accounts';
  try {
    const { dir } = makeRepo();
    const cfg = loadConfig(dir);
    cfg.providers = {
      acctAgent: {
        type: 'cli', preset: 'codex', enabled: true, bin: 'cli-acct-idle', idleTimeoutMin: 0.015,
        accounts: [{ label: 'work1', enabled: true }, { label: 'work2', enabled: true }],
      },
    };
    const s = await dispatch(cfg, { role: 'ask', task: 'q6', chain: ['acctAgent'] });
    assert.equal(s.winner, 'acctAgent');
    assert.equal(s.account, 'work1');
    assert.equal(s.attempts.length, 2);
    assert.deepEqual(s.attempts.map((a) => [a.account, a.retryOf || null, a.ok]), [
      ['work1', null, false],
      ['work1', 'idle', true],
    ]);
    const calls = JSON.parse(fs.readFileSync(acctFile, 'utf8'));
    assert.equal(calls.length, 2);
    assert.equal(calls[1].home, calls[0].home, 'same CODEX_HOME used on restart');
    assert.match(calls[0].home, /work1$/);
    assert.ok(s.warnings.includes('acctAgent went silent; restarted it once'));
  } finally {
    if (prevExp === undefined) delete process.env.CONDUCTOR_AI_EXPERIMENTAL; else process.env.CONDUCTOR_AI_EXPERIMENTAL = prevExp;
  }
});

