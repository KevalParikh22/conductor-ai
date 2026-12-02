import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isolateHome, makeRepo, tmpdir } from './helpers.js';

const home = isolateHome();
const { initProject, codexHasConductor, agyHasConductor } = await import('../src/init.js');
const { listRunResources, readRunResource } = await import('../src/mcp.js');
const BIN = fileURLToPath(new URL('../bin/sanchalak.js', import.meta.url));

function mcpSession(cwd) {
  const env = { ...process.env, SANCHALAK_HOME: home };
  delete env.NODE_TEST_CONTEXT;
  const child = spawn(process.execPath, [BIN, 'mcp'], { cwd, env, stdio: ['pipe', 'pipe', 'pipe'] });
  let buf = '';
  const waiters = new Map();
  child.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const msg = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      waiters.get(msg.id)?.(msg);
    }
  });
  let id = 0;
  return {
    request: (method, params) => new Promise((resolve) => {
      const n = ++id;
      waiters.set(n, resolve);
      child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: n, method, params }) + '\n');
    }),
    close: () => child.stdin.end(),
  };
}

test('init replaces untouched legacy MCP entries in mcpServers JSON (.mcp.json and .agents/mcp_config.json)', () => {
  for (const [controller, file] of [['claude-code', '.mcp.json'], ['antigravity', '.agents/mcp_config.json']]) {
    for (const key of ['conductor-ai', 'conductor']) {
      for (const cmd of ['conductor-ai', 'conductor', 'sanchalak']) {
        const { dir } = makeRepo({ files: { [file]: JSON.stringify({ mcpServers: { [key]: { command: cmd, args: ['mcp'] }, other: { command: 'x' } } }) } });
        initProject(dir, { controller });
        const servers = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')).mcpServers;
        assert.deepEqual(servers, { other: { command: 'x' }, sanchalak: { command: 'sanchalak', args: ['mcp'] } }, `${controller} ${key}/${cmd}`);
      }
    }
  }
});

test('init replaces untouched legacy MCP entries in opencode.json and .vscode/mcp.json', () => {
  for (const key of ['conductor-ai', 'conductor']) {
    for (const cmd of ['conductor-ai', 'conductor', 'sanchalak']) {
      const { dir } = makeRepo({ files: { 'opencode.json': JSON.stringify({ mcp: { [key]: { type: 'local', command: [cmd, 'mcp'], enabled: true }, keep: { type: 'local', command: ['other'] } } }) } });
      initProject(dir, { controller: 'opencode' });
      const mcp = JSON.parse(fs.readFileSync(path.join(dir, 'opencode.json'), 'utf8')).mcp;
      assert.deepEqual(mcp, { keep: { type: 'local', command: ['other'] }, sanchalak: { type: 'local', command: ['sanchalak', 'mcp'], enabled: true } }, `opencode ${key}/${cmd}`);
    }
  }

  for (const key of ['conductor-ai', 'conductor']) {
    for (const cmd of ['conductor-ai', 'conductor', 'sanchalak']) {
      const { dir } = makeRepo({ files: { '.vscode/mcp.json': JSON.stringify({ servers: { [key]: { type: 'stdio', command: cmd, args: ['mcp'] }, other: { type: 'stdio', command: 'x' } } }) } });
      initProject(dir, { controller: 'claude-code' });
      const servers = JSON.parse(fs.readFileSync(path.join(dir, '.vscode/mcp.json'), 'utf8')).servers;
      assert.deepEqual(servers, { other: { type: 'stdio', command: 'x' }, sanchalak: { type: 'stdio', command: 'sanchalak', args: ['mcp'] } }, `vscode ${key}/${cmd}`);
    }
  }
});

test('init leaves modified legacy MCP entries untouched across all project config formats', () => {
  const customArgs = { command: 'conductor-ai', args: ['mcp', '--verbose'] };
  const customCmd = { command: '/opt/bin/conductor', args: ['mcp'] };

  const claude = makeRepo({ files: { '.mcp.json': JSON.stringify({ mcpServers: { 'conductor-ai': customArgs } }) } }).dir;
  initProject(claude, { controller: 'claude-code' });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(claude, '.mcp.json'), 'utf8')).mcpServers['conductor-ai'], customArgs);

  const agy = makeRepo({ files: { '.agents/mcp_config.json': JSON.stringify({ mcpServers: { conductor: customCmd } }) } }).dir;
  initProject(agy, { controller: 'antigravity' });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(agy, '.agents/mcp_config.json'), 'utf8')).mcpServers.conductor, customCmd);

  const ocCustom = { type: 'local', command: ['conductor-ai', 'mcp', '--port', '9'], enabled: true };
  const oc = makeRepo({ files: { 'opencode.json': JSON.stringify({ mcp: { 'conductor-ai': ocCustom } }) } }).dir;
  initProject(oc, { controller: 'opencode' });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(oc, 'opencode.json'), 'utf8')).mcp['conductor-ai'], ocCustom);

  const vsCustom = { type: 'stdio', command: 'conductor-ai', args: ['other'] };
  const vs = makeRepo({ files: { '.vscode/mcp.json': JSON.stringify({ servers: { 'conductor-ai': vsCustom } }) } }).dir;
  initProject(vs, { controller: 'claude-code' });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(vs, '.vscode/mcp.json'), 'utf8')).servers['conductor-ai'], vsCustom);
});

test('codexHasConductor and agyHasConductor accept sanchalak and legacy keys', () => {
  const dir = tmpdir('mcp-detect-');
  const toml = path.join(dir, 'config.toml');
  assert.equal(codexHasConductor(toml), false);
  fs.writeFileSync(toml, '[mcp_servers.other]\ncommand = "x"\n');
  assert.equal(codexHasConductor(toml), false);
  for (const header of ['sanchalak', '"sanchalak"', 'conductor-ai', '"conductor-ai"', 'conductor', '"conductor"']) {
    fs.writeFileSync(toml, `[mcp_servers.${header}]\ncommand = "x"\n`);
    assert.equal(codexHasConductor(toml), true, header);
  }

  const agyCfg = path.join(dir, 'mcp_config.json');
  assert.equal(agyHasConductor(agyCfg), false);
  fs.writeFileSync(agyCfg, JSON.stringify({ mcpServers: { other: { command: 'x' } } }));
  assert.equal(agyHasConductor(agyCfg), false);
  for (const key of ['sanchalak', 'conductor-ai', 'conductor']) {
    fs.writeFileSync(agyCfg, JSON.stringify({ mcpServers: { [key]: { command: key, args: ['mcp'] } } }));
    assert.equal(agyHasConductor(agyCfg), true, key);
  }
});

test('MCP server: tools/list has no conductor_ai_ names; tools/call conductor_ai_status matches sanchalak_status', async () => {
  const { dir } = makeRepo();
  const m = mcpSession(dir);
  try {
    await m.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    const list = await m.request('tools/list', {});
    const names = list.result.tools.map((t) => t.name);
    assert.ok(names.length > 0 && names.every((n) => n.startsWith('sanchalak_')));
    assert.ok(!names.some((n) => n.startsWith('conductor_ai_')));

    const canonical = await m.request('tools/call', { name: 'sanchalak_status', arguments: {} });
    const aliased = await m.request('tools/call', { name: 'conductor_ai_status', arguments: {} });
    assert.deepEqual(aliased.result, canonical.result);

    const rulesAlias = await m.request('tools/call', { name: 'conductor_ai_rules', arguments: {} });
    assert.match(rulesAlias.result.content[0].text, /No project rules yet/);

    const bad = await m.request('tools/call', { name: 'conductor_ai_nonexistent', arguments: {} });
    assert.equal(bad.error.code, -32602);
    const wrongPrefix = await m.request('tools/call', { name: 'conductor_status', arguments: {} });
    assert.equal(wrongPrefix.error.code, -32602);
  } finally {
    m.close();
  }
});

test('MCP resources: conductor-ai://runs/* resolves like sanchalak://runs/* while listing stays sanchalak://', async () => {
  const { dir } = makeRepo();
  const runId = '20261201-010203-ask';
  const runDir = path.join(dir, '.sanchalak', 'runs', runId);
  fs.mkdirSync(runDir, { recursive: true });
  fs.writeFileSync(path.join(runDir, 'summary.json'), JSON.stringify({
    role: 'ask', mode: 'read', task: 'check', startedAt: 1700000000000, winner: 'opencode', status: '## RESULT: DONE', attempts: [], applied: [], rejected: [], changed: [], warnings: [],
  }));

  const listed = listRunResources(dir);
  assert.deepEqual(listed.map((r) => r.uri), ['sanchalak://runs/latest', `sanchalak://runs/${runId}`]);

  const byId = readRunResource(dir, `conductor-ai://runs/${runId}`);
  const byIdNew = readRunResource(dir, `sanchalak://runs/${runId}`);
  assert.equal(byId.uri, `conductor-ai://runs/${runId}`);
  assert.equal(byId.text, byIdNew.text);

  const latest = readRunResource(dir, 'conductor-ai://runs/latest');
  assert.equal(latest.uri, 'conductor-ai://runs/latest');
  assert.equal(latest.text, readRunResource(dir, 'sanchalak://runs/latest').text);

  assert.equal(readRunResource(dir, 'conductor-ai://runs/../x'), null);
  assert.equal(readRunResource(dir, 'conductor://runs/latest'), null);

  const m = mcpSession(dir);
  try {
    await m.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } });
    const res = await m.request('resources/read', { uri: 'conductor-ai://runs/latest' });
    assert.equal(res.result.contents[0].uri, 'conductor-ai://runs/latest');
    assert.equal(res.result.contents[0].text, byIdNew.text);
  } finally {
    m.close();
  }
});
