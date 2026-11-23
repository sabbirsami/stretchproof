#!/usr/bin/env node
// Claude Code hook entry: `guard.mjs session-start` (async) and `guard.mjs stop`.
// Always exits 0; a block is expressed as {"decision":"block"} on stdout.
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onSessionStart, onStop, pageRoutes, readJson, readKnown, stateFile, writeJson } from './guard-lib.mjs';
import { resolveCli } from './sp.mjs';

const mode = process.argv[2];

async function main() {
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  let input = {};
  try {
    input = JSON.parse(raw || '{}');
  } catch {
    // ignore malformed input
  }
  if (process.env.STRETCHPROOF_GUARD === 'off') return;
  const projectDir = process.env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const dataDir = process.env.CLAUDE_PLUGIN_DATA || join(tmpdir(), 'stretchproof-guard');
  const file = stateFile(dataDir, input.session_id ?? 'default');

  const reachable = async (url) => {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(1500), redirect: 'follow' });
      return res.status < 500;
    } catch {
      return false;
    }
  };
  const scan = async (url, routes) => {
    const cli = resolveCli(projectDir, { ...process.env, STRETCHPROOF_NO_INSTALL: '1' });
    if (!cli.compatible) return null;
    const args = [...cli.pre, 'scan', url, '--routes', routes.join(','), '--preset', 'quick', '--format', 'json', '--fail-on', 'none', '--no-save', '--project', projectDir];
    const r = spawnSync(cli.cmd, args, { cwd: projectDir, encoding: 'utf8', timeout: 75_000, maxBuffer: 32 * 1024 * 1024, shell: Boolean(cli.shell) });
    if (r.status !== 0 || !r.stdout) return null;
    try {
      return JSON.parse(r.stdout);
    } catch {
      return null;
    }
  };

  if (mode === 'session-start') {
    const now = Date.now();
    // Record the start time first: Stop may run before the async baseline scan finishes.
    writeJson(file, { blocks: 0, startedAt: now, lastCheckAt: null, baseline: {}, routes: [] });
    const fresh = await onSessionStart({ now, projectDir, reachable, scan, routes: pageRoutes(projectDir, 4) });
    const current = readJson(file, {});
    writeJson(file, { ...current, baseline: fresh.baseline, routes: fresh.routes });
    return;
  }
  if (mode === 'stop') {
    const { output, state } = await onStop(input, {
      now: Date.now(),
      projectDir,
      state: readJson(file, {}),
      reachable,
      scan,
      known: readKnown(projectDir),
    });
    writeJson(file, state);
    if (output) process.stdout.write(`${JSON.stringify(output)}\n`);
  }
}

main()
  .catch(() => undefined)
  .finally(() => {
    // Let stdout drain: process.exit() can drop piped output.
    process.exitCode = 0;
  });
