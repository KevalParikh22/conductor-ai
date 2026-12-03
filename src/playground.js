import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_DIRNAME } from './config.js';
import { writeJSON, readJSON, timestamp } from './util.js';
import { UsageError } from './core.js';
import { compareRow } from './replay.js';

const playsDir = (root) => path.join(root, PROJECT_DIRNAME, 'plays');

export function startPlay(root, { task, role = 'build', files = [], providers } = {}) {
  if (typeof task !== 'string' || !task.trim()) throw new UsageError('playground needs a task');
  if (!Array.isArray(providers) || providers.length < 2 || providers.length > 6 || providers.some((p) => !p)) {
    throw new UsageError('playground needs 2 to 6 providers');
  }
  const id = `${timestamp()}-${process.pid}-${Math.random().toString(36).slice(2, 7)}`;
  const play = { id, task, role, files, state: 'queued', startedAt: new Date().toISOString(), providers: providers.map((provider) => ({ provider, state: 'queued' })) };
  writeJSON(path.join(playsDir(root), id, 'play.json'), play);
  return play;
}

export async function runPlay(cfg, play, { dispatch, compactDiff, concurrency = 2 } = {}) {
  if (typeof dispatch !== 'function') throw new TypeError('dispatch is required');
  const root = cfg.root;
  const file = path.join(playsDir(root), play.id, 'play.json');
  const save = () => writeJSON(file, play);
  const width = Math.max(1, Math.floor(Number(concurrency) || 1));
  play.state = 'running'; save();
  let next = 0;
  const worker = async () => {
    while (true) {
      const index = next++;
      if (index >= play.providers.length) return;
      const item = play.providers[index];
      item.state = 'running'; item.startedAt = new Date().toISOString(); save();
      try {
        const summary = await dispatch(cfg, { role: play.role, task: play.task, files: play.files, provider: item.provider,
          chain: [item.provider], worktree: true, worktreeId: `${play.id}-${item.provider}`, replace: true });
        item.summary = summary;
        item.diff = compactDiff ? await compactDiff(root, summary) : null;
        item.state = 'done';
      } catch (error) {
        item.state = 'failed'; item.error = error.message;
      }
      item.finishedAt = new Date().toISOString(); save();
    }
  };
  await Promise.all(Array.from({ length: Math.min(width, play.providers.length) }, worker));
  play.state = play.providers.every((p) => p.state === 'done') ? 'done' : 'failed';
  play.finishedAt = new Date().toISOString(); save();
  return play;
}

export function listPlays(root) {
  let dirs = [];
  try { dirs = fs.readdirSync(playsDir(root), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse(); } catch { return []; }
  return dirs.slice(0, 20).map((id) => readJSON(path.join(playsDir(root), id, 'play.json'), null)).filter(Boolean);
}

export function readPlay(root, id) {
  if (!id || /[\\/]/.test(id)) return null;
  let dirs = [];
  try { dirs = fs.readdirSync(playsDir(root)); } catch { return null; }
  const hits = dirs.includes(id) ? [id] : dirs.filter((d) => d.startsWith(id));
  if (hits.length !== 1) return null;
  return readJSON(path.join(playsDir(root), hits[0], 'play.json'), null);
}

export function playCompareRows(root, play) {
  return play.providers.filter((p) => p.summary).map((p) => compareRow(root, p.summary, { label: p.provider }));
}
