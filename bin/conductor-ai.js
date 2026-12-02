#!/usr/bin/env node
// The old command name: say it was renamed (once a day), then run the new CLI unchanged.
import path from 'node:path';
import { GLOBAL_DIR, migrateGlobalDir, readJSON, writeJSON } from '../src/util.js';

const NOTICE = 'conductor-ai is now sanchalak: use "sanchalak …" (this name keeps working for now)';
const argv = process.argv.slice(2).filter((a) => a !== '--no-color');
const cmd = argv[0] && !argv[0].startsWith('-') ? argv[0] : 'help';
if (cmd !== 'mcp' && !argv.includes('--json')) {
  migrateGlobalDir(); // before the state file makes the new settings folder exist
  const file = path.join(GLOBAL_DIR, 'state.json');
  const state = readJSON(file, {});
  const today = new Date().toISOString().slice(0, 10);
  if (state.conductorAiNotice !== today) {
    process.stderr.write(`${NOTICE}\n`);
    writeJSON(file, { ...state, conductorAiNotice: today });
  }
}
await import('./sanchalak.js');
