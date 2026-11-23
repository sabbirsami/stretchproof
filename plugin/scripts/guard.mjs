#!/usr/bin/env node
// Guard hook entry for every supported agent:
//   guard.mjs session-start [--agent <a>] [--detach]   record the session start, capture a baseline
//   guard.mjs stop [--agent <a>]                        re-check edited pages, block on new issues
//   guard.mjs baseline --agent <a> --session <id> --project <dir>   (internal, spawned by --detach)
// Always exits 0 so a hook problem never breaks the agent session; a block is printed as JSON on stdout.
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { formatOutput, guardDataDir, normalizeInput, parseArgs, scanHint } from './guard-agents.mjs';
import { onSessionStart, onStop, pageRoutes, readJson, readKnown, stateFile, writeJson } from './guard-lib.mjs';
import { resolveCli } from './sp.mjs';

async function readStdin() {
  if (process.stdin.isTTY) return {};
  let raw = '';
  for await (const chunk of process.stdin) raw += chunk;
  try {
    return JSON.parse(raw || '{}');
  } catch {
    return {};
  }
}

const reachable = async (url) => {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500), redirect: 'follow' });
    return res.status < 500;
  } catch {
    return false;
  }
};

function scanner(projectDir) {
  return async (url, routes) => {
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
}

async function baseline(file, projectDir, now) {
  const fresh = await onSessionStart({
    now,
    projectDir,
    reachable,
    scan: scanner(projectDir),
    routes: pageRoutes(projectDir, 4),
    allowRemote: process.env.STRETCHPROOF_GUARD_ALLOW_REMOTE === '1',
  });
  const current = readJson(file, {});
  writeJson(file, { ...current, baseline: fresh.baseline, routes: fresh.routes });
}

async function main() {
  if (process.env.STRETCHPROOF_GUARD === 'off') return;
  let args;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch {
    return; // misconfigured hook: stay silent rather than break the session
  }
  const input = args.mode === 'baseline' ? {} : await readStdin();
  const norm = normalizeInput(args.agent, input, process.env, process.cwd());
  const sessionId = args.session ?? norm.sessionId;
  const projectDir = args.project ?? norm.projectDir;
  const file = stateFile(guardDataDir(process.env, args.agent), sessionId);
  const now = Date.now();

  if (args.mode === 'session-start') {
    // Record the start time first: Stop may run before the baseline scan finishes.
    writeJson(file, { blocks: 0, startedAt: now, lastCheckAt: null, baseline: {}, routes: [] });
    if (!args.detach) return baseline(file, projectDir, now);
    // Hosts whose session-start hooks block the session get the baseline from a detached process.
    const self = fileURLToPath(import.meta.url);
    spawn(process.execPath, [self, 'baseline', '--agent', args.agent, '--session', sessionId, '--project', projectDir], {
      detached: true,
      stdio: 'ignore',
      env: process.env,
    }).unref();
    return;
  }
  if (args.mode === 'baseline') return baseline(file, projectDir, now);

  const { output, state } = await onStop(input, {
    now,
    projectDir,
    state: readJson(file, {}),
    reachable,
    scan: scanner(projectDir),
    known: readKnown(projectDir),
    allowRemote: process.env.STRETCHPROOF_GUARD_ALLOW_REMOTE === '1',
    scanHint: scanHint(args.agent),
  });
  writeJson(file, state);
  const line = formatOutput(args.agent, output);
  if (line) process.stdout.write(`${line}\n`);
}

main()
  .catch(() => undefined)
  .finally(() => {
    // Let stdout drain: process.exit() can drop piped output.
    process.exitCode = 0;
  });
