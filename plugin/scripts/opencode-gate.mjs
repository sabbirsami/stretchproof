// Checkpoint gate for OpenCode. Plain Node, no dependencies.
//
// The fix skill tells the agent to save a checkpoint before every edit and to leave a running dev
// server alone. A live OpenCode run (2026-11-28) showed that a weak model can skip both. While the
// fix workflow is active in an OpenCode session, this gate makes them hard rules:
//   - an edit or write to a project source file is refused until a checkpoint saved during the
//     fix lists that file, and the refusal tells the agent the exact command to run;
//   - a shell command that would stop, restart or start a dev server is refused while the
//     project's known local dev server is answering.
//
// Hook names and shapes come from the OpenCode plugin API types in @opencode-ai/plugin 1.19.3
// (`tool.execute.before(input: { tool, sessionID, callID }, output: { args })`,
// `tool.execute.after(input: { tool, sessionID, callID, args }, output)`,
// `command.execute.before(input: { command, sessionID, arguments })`), checked 2026-11-29.
// Refusing a tool call by throwing from `tool.execute.before`, and the refusal text reaching the
// model as the tool's error, was confirmed against OpenCode 1.19.3 (test/opencode-live.test.ts).
// Tool argument names differ between OpenCode versions (`filePath` or `path`, `bash` or `shell`),
// so both spellings are read.
import { join, relative, resolve, sep, isAbsolute } from 'node:path';
import { readFileSync } from 'node:fs';
import { isCovered, isSourceFile, nextFixId, readSession } from './fix-session.mjs';
import { isLocalUrl } from './local-url.mjs';

const EDIT_TOOLS = new Set(['edit', 'write', 'patch', 'multiedit', 'apply_patch']);
const SHELL_TOOLS = new Set(['bash', 'shell']);
const FIX_SKILL = 'stretchproof-fix';
// Stopping a server: kill, pkill, killall, fuser -k, lsof … | xargs kill, npx kill-port.
const STOP = /\b(pkill|killall|kill|fuser\s+-k|kill-port)\b/;
// Name-matching kills: they can stop other projects' servers (or any process), so they are never allowed during a fix.
const BROAD_KILL = /\b(pkill|killall)\b/;
// Starting one: package-manager dev/start/serve/preview scripts, the common dev servers run
// directly or through npx, and `node serve.mjs`-style scripts. Builds (`vite build`) do not count.
const START = new RegExp(
  [
    String.raw`\b(npm|pnpm|yarn|bun)\s+(run\s+)?(dev|start|serve|preview)\b`,
    String.raw`\b(npx|pnpx|bunx)\s+(vite(?!\s+build)|next\s+(dev|start)|astro\s+(dev|preview)|nuxt\s+(dev|preview)|serve|http-server|live-server)\b`,
    String.raw`(^|[;&|(]\s*)(vite(?!\s+build)|next\s+(dev|start)|astro\s+(dev|preview)|nuxt\s+(dev|preview))(\s|$)`,
    String.raw`\bnode\s+(\S*\/)?(serve|server|dev-server)\.[mc]?js\b`,
  ].join('|'),
);

const readJson = (path) => {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return {};
  }
};

/** Dev server URL the project is known to use (config, then the last scan), only when it is local. */
function knownLocalUrl(root) {
  const url = readJson(join(root, 'stretchproof.config.json')).baseUrl ?? readJson(join(root, '.stretchproof', 'state.json')).baseUrl;
  return typeof url === 'string' && isLocalUrl(url) ? url : null;
}

async function answers(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500), redirect: 'manual' });
    return res.status < 500;
  } catch {
    return false;
  }
}

/** Paths an edit-type tool call will write. */
export function editTargets(tool, args = {}) {
  if (tool === 'patch' || tool === 'apply_patch') {
    const text = String(args.patchText ?? args.patch_text ?? args.patch ?? args.input ?? '');
    return [...text.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$|^\*\*\* Move to: (.+)$/gm)].map((m) => (m[1] ?? m[2]).trim());
  }
  const p = args.filePath ?? args.path ?? args.file_path ?? args.file;
  return typeof p === 'string' ? [p] : [];
}

/** The shell command with quoted strings removed, so `grep "npm run dev"` is not taken for a server start. */
const unquoted = (cmd) => String(cmd ?? '').replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, "''");

/**
 * The plugin hooks. `root` is the project folder (the one holding .stretchproof/).
 * deps: { now?, reachable?(url) => Promise<boolean>, env? } for tests.
 */
export function createGate(root, deps = {}) {
  const now = deps.now ?? Date.now;
  const reachable = deps.reachable ?? answers;
  const env = deps.env ?? process.env;
  const sessions = new Map(); // OpenCode session id → { firstSeen, activatedAt?, startedServer }
  const sp = join(root, '.agents', 'skills', FIX_SKILL, 'scripts', 'sp.mjs');

  const session = (id) => {
    if (!sessions.has(id)) sessions.set(id, { firstSeen: now(), activatedAt: null, startedServer: false });
    return sessions.get(id);
  };
  const activate = (id) => {
    const s = session(id);
    if (s.activatedAt === null) s.activatedAt = now();
  };
  /** Start of the active fix in this OpenCode session, or null when no fix is active. */
  const fixSince = (id) => {
    const s = session(id);
    // A `checkpoint start` from this OpenCode session counts; a stale one from an earlier, unfinished run does not.
    const file = readSession(root);
    const fromFile = file && file.startedAtMs >= s.firstSeen ? file.startedAtMs : null;
    if (s.activatedAt === null && fromFile === null) return null;
    return Math.max(s.activatedAt ?? 0, fromFile ?? 0);
  };
  const rel = (p) => {
    const r = relative(root, resolve(root, p));
    return !r || r.startsWith('..') || isAbsolute(r) ? null : r.split(sep).join('/');
  };

  if (env.STRETCHPROOF_GUARD === 'off') return {};

  return {
    'command.execute.before': async (input) => {
      if (input?.command === FIX_SKILL) activate(input.sessionID);
    },

    'tool.execute.before': async (input, output) => {
      const { tool, sessionID } = input ?? {};
      const args = output?.args ?? {};
      if (tool === 'skill' && JSON.stringify(args).includes(FIX_SKILL)) return activate(sessionID);
      if (tool === 'read' && /stretchproof-fix[\\/]SKILL\.md$/.test(String(args.filePath ?? args.path ?? ''))) return activate(sessionID);

      if (SHELL_TOOLS.has(tool)) {
        const raw = String(args.command ?? args.cmd ?? '');
        if (/stretchproof-fix[\\/]scripts[\\/]sp\.mjs/.test(raw)) activate(sessionID);
        const cmd = unquoted(raw);
        if (fixSince(sessionID) === null) return;
        if (BROAD_KILL.test(cmd)) {
          throw new Error(
            'stretchproof: pkill and killall stop every matching process, including dev servers of other projects. ' +
              'The stretchproof-fix skill never stops a server it did not start. To stop one you started, use its PID (kill <pid>).',
          );
        }
        const stop = STOP.test(cmd);
        const start = START.test(cmd);
        if (!stop && !start) return;
        const s = session(sessionID);
        if (stop && s.startedServer) return; // stopping the server this session started is the skill's clean-up step
        const url = knownLocalUrl(root);
        if (url && (await reachable(url))) {
          throw new Error(
            `stretchproof: the dev server at ${url} is already running. The stretchproof-fix skill uses the running server as it is: ` +
              'do not stop, restart or start another one; re-run the scan instead (a hot-reloading server picks up edits on its own). ' +
              'If the server really needs a restart, ask the user to do it.',
          );
        }
        if (start) s.startedServer = true;
        return;
      }

      if (!EDIT_TOOLS.has(tool)) return;
      const since = fixSince(sessionID);
      if (since === null) return;
      for (const target of editTargets(tool, args)) {
        const r = rel(target);
        if (!r || !isSourceFile(r) || isCovered(root, since, r)) continue;
        throw new Error(
          `stretchproof: save a checkpoint before editing ${r}. Run this from the project root, then retry the edit:\n` +
            `  node "${sp}" checkpoint save ${nextFixId(root)} ${r}\n` +
            'The stretchproof-fix skill requires a checkpoint before every edit, so a fix that breaks another width can be rolled back. ' +
            'This rule is enforced by the stretchproof OpenCode plugin while the fix is running.',
        );
      }
    },

    'tool.execute.after': async (input) => {
      if (!SHELL_TOOLS.has(input?.tool)) return;
      // `checkpoint clear` is the fix skill's last step: the fix is over for this OpenCode session.
      if (/\bcheckpoint\s+clear\b/.test(unquoted(input.args?.command ?? input.args?.cmd))) {
        const s = session(input.sessionID);
        s.activatedAt = null;
        s.firstSeen = now();
      }
    },
  };
}
