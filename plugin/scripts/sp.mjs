#!/usr/bin/env node
// Run the stretchproof CLI from a plugin skill or hook.
// Resolution order: $STRETCHPROOF_BIN, the project's node_modules/.bin, then npx.
// Set STRETCHPROOF_NO_INSTALL=1 (hooks do) to never download anything.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

export const CLI_RANGE = '^0.1';

export function resolveCli(cwd, env = process.env) {
  if (env.STRETCHPROOF_BIN) return { cmd: process.execPath, pre: [env.STRETCHPROOF_BIN], via: 'STRETCHPROOF_BIN' };
  const local = join(cwd, 'node_modules', '.bin', process.platform === 'win32' ? 'stretchproof.cmd' : 'stretchproof');
  if (existsSync(local)) return { cmd: local, pre: [], via: 'project' };
  const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  return env.STRETCHPROOF_NO_INSTALL
    ? { cmd: npx, pre: ['--no-install', 'stretchproof'], via: 'npx-cache' }
    : { cmd: npx, pre: ['-y', `stretchproof@${CLI_RANGE}`], via: 'npx' };
}

const isMain = process.argv[1] && import.meta.url.endsWith(process.argv[1].split(/[\\/]/).pop());
if (isMain) {
  const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const args = process.argv.slice(2);
  const cli = resolveCli(cwd);
  if (args[0] === '--which') {
    console.log(`${cli.via}: ${[cli.cmd, ...cli.pre].join(' ')}`);
    process.exit(0);
  }
  const r = spawnSync(cli.cmd, [...cli.pre, ...args], { stdio: 'inherit', cwd, shell: process.platform === 'win32' });
  process.exit(r.status ?? 2);
}
