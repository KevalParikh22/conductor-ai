// sanchalak is the command; conductor-ai stays as a shim for existing users (the short `conductor` name belongs to other tools).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

test('sanchalak is the command, conductor-ai a back-compat shim', () => {
  assert.deepEqual(pkg.bin, { 'sanchalak': 'bin/sanchalak.js', 'conductor-ai': 'bin/conductor-ai.js' }, 'the old name stays as a shim');
});
