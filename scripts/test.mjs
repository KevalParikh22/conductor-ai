// npm test: node --test on test/*.test.js. The file list is built here because Node 20 doesn't expand globs itself,
// and Windows shells don't either (macOS and Linux shells did it for us).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
const files = fs.readdirSync('test').filter((f) => f.endsWith('.test.js')).sort().map((f) => `test/${f}`);
// Every temp folder the tests make (and the code they run makes) goes into one folder of this run, removed at the end:
// a full run used to leave ~20,000 entries in the system temp folder, and a small /tmp ran out of inodes.
// shortcut: a run killed with SIGKILL leaves its folder behind; it is one folder, named sanchalak-tests-*.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sanchalak-tests-'));
const env = { ...process.env, TMPDIR: tmp, TMP: tmp, TEMP: tmp };
let r;
try { r = spawnSync(process.execPath, ['--test', ...process.argv.slice(2), ...files], { stdio: 'inherit', env }); }
finally { fs.rmSync(tmp, { recursive: true, force: true }); }
process.exit(r?.status ?? 1);
