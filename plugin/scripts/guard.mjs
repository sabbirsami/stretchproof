#!/usr/bin/env node
// Guard hook entry for every supported agent:
//   guard.mjs session-start [--agent <a>] [--detach]   record the session start, capture a baseline
//   guard.mjs stop [--agent <a>]                        re-check edited pages, block on new issues
//   guard.mjs baseline --agent <a> --session <id> --project <dir>   (internal, spawned by --detach)
// Always exits 0 so a hook problem never breaks the agent session; a block is printed as JSON on stdout.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { formatOutput, guardDataDir, normalizeInput, parseArgs, scanHint } from './guard-agents.mjs';
import { SCAN_TIMEOUT, onSessionStart, onStop, pageRoutes, probe, readJson, readKnown, scanFailure, stateFile, writeJson } from './guard-lib.mjs';
import { CLI_RANGE, resolveCli, safeForCli } from './sp.mjs';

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

const reachable = probe;
const allowRemote = () => process.env.STRETCHPROOF_GUARD_ALLOW_REMOTE === '1';

// Where the stop check keeps its last result, so `stretchproof accept <id> --from <this>` can find the
// issue it reported. Not .stretchproof/last/: a fix session in progress keeps its own results there.
export const GUARD_RESULT = '.stretchproof/guard/result.json';

function saveResult(projectDir, json) {
  try {
    const state = join(projectDir, '.stretchproof');
    const fresh = !existsSync(state);
    mkdirSync(join(state, 'guard'), { recursive: true });
    if (fresh) writeFileSync(join(state, '.gitignore'), '*\n');
    writeFileSync(join(projectDir, GUARD_RESULT), json);
  } catch {
    // a read-only project only loses the accept shortcut
  }
}

function scanner(projectDir, { save = false } = {}) {
  return async (url, routes) => {
    const cli = resolveCli(projectDir, { ...process.env, STRETCHPROOF_NO_INSTALL: '1' });
    if (!cli.compatible) return { error: `the installed stretchproof CLI (${cli.version ?? 'unknown version'}) is too old or too new for this guard. Run: npm install --save-dev stretchproof@${CLI_RANGE}` };
    const args = [...cli.pre, 'scan', url, '--routes', routes.join(','), '--preset', 'quick', '--format', 'json', '--fail-on', 'none', '--no-save', '--project', projectDir];
    // Block every non-local request, including redirects, unless the user allowed remote servers.
    if (!allowRemote()) args.push('--local-only');
    // The URL and routes come from the repository's config: never let cmd.exe parse them.
    if (!safeForCli(cli, args)) return null;
    const r = spawnSync(cli.cmd, args, { cwd: projectDir, encoding: 'utf8', timeout: SCAN_TIMEOUT, maxBuffer: 32 * 1024 * 1024, shell: Boolean(cli.shell) });
    if (r.status !== 0 || !r.stdout) return { error: scanFailure(cli, r) };
    try {
      const result = JSON.parse(r.stdout);
      if (save) saveResult(projectDir, r.stdout);
      return result;
    } catch {
      return { error: scanFailure(cli, { ...r, stderr: '' }) };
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
    allowRemote: allowRemote(),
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
    // Claude Code re-runs SessionStart after compacting, possibly mid-turn, and Claude Code and Gemini CLI
    // run it again when a session is resumed. A new baseline then would absorb issues the agent already
    // introduced and reset the block cap, so keep the session's state.
    if ((input.source === 'compact' || input.source === 'resume') && readJson(file, null)?.startedAt) return;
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
    scan: scanner(projectDir, { save: true }),
    known: readKnown(projectDir),
    allowRemote: allowRemote(),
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
