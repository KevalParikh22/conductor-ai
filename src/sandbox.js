import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { run, which } from './util.js';
import { DEFAULT_LINKS } from './worktree.js';

export function sandboxKind(settings = {}, { env = process.env, which: find = which } = {}) {
  const requested = settings.sandbox || 'auto';
  if (requested !== 'auto') {
    const file = find(requested);
    return file ? { kind: requested } : { kind: null, error: `sandbox not available: ${requested}` };
  }
  const candidates = process.platform === 'linux' ? ['bwrap', 'podman', 'docker'] : ['podman', 'docker'];
  for (const kind of candidates) if (find(kind)) return { kind };
  return { kind: null, error: 'no sandbox runtime available' };
}

export function linkedTargets(cwd) {
  const root = fs.realpathSync(cwd);
  const targets = [];
  for (const name of DEFAULT_LINKS) {
    try {
      const link = path.join(root, name);
      if (!fs.lstatSync(link).isSymbolicLink()) continue;
      const target = fs.realpathSync(link);
      if (!target.startsWith(root + path.sep)) targets.push(target);
    } catch { /* missing or dangling link */ }
  }
  return targets;
}

export function sandboxArgv(kind, { line, cwd, ro = [], env = process.env, home = os.homedir(), path: searchPath = process.env.PATH, image = 'node:alpine', uid = process.getuid?.() ?? 1000, gid = process.getgid?.() ?? 1000 }) {
  const args = [];
  if (kind === 'bwrap') {
    // Everything is read-only except the workspace; a fresh /proc and /dev keep host state out of sight.
    args.push('--die-with-parent', '--unshare-net', '--ro-bind', '/', '/', '--proc', '/proc', '--dev', '/dev');
    args.push('--bind', cwd, cwd);
    for (const dir of ro) args.push('--ro-bind', dir, dir);
    for (const dir of linkedTargets(cwd)) args.push('--ro-bind', dir, dir);
    // No host home: commands get an empty, non-existent one.
    args.push('--chdir', cwd, '--setenv', 'HOME', '/nonexistent', '--setenv', 'PATH', searchPath, '--', 'bash', '-c', line);
    return { file: 'bwrap', args };
  }
  if (kind === 'docker' || kind === 'podman') {
    args.push('run', '--rm', '--network', 'none', '--user', `${uid}:${gid}`, '--workdir', '/workspace', '-v', `${cwd}:/workspace:rw`);
    for (const dir of ro) args.push('-v', `${dir}:${dir}:ro`);
    for (const dir of linkedTargets(cwd)) args.push('-v', `${dir}:${dir}:ro`);
    for (const key of Object.keys(env)) args.push('-e', key);
    args.push(image, 'bash', '-c', line);
    return { file: kind, args };
  }
  throw new Error(`unknown sandbox kind: ${kind}`);
}

export async function runSandboxed(line, { cwd, env = process.env, timeoutMs, settings = {}, ro = [] } = {}) {
  const selected = sandboxKind(settings, { env });
  if (!selected.kind) return { code: null, stdout: '', stderr: selected.error, timedOut: false, error: selected.error, sandbox: null };
  const command = sandboxArgv(selected.kind, { line, cwd, ro, env });
  const result = await run(command.file, command.args, { cwd, env, timeoutMs });
  return { ...result, sandbox: selected.kind };
}
