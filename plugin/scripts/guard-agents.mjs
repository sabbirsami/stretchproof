// Per-agent hook adapters for the guard: argument parsing, input normalisation, output shape.
// Plain Node, no dependencies. Contracts verified against each platform's hook docs on 2026-11-23.
import { chmodSync, lstatSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const AGENTS = ['claude', 'codex', 'cursor', 'copilot', 'gemini'];
const MODES = ['session-start', 'stop', 'baseline'];

export function parseArgs(argv) {
  const [mode, ...rest] = argv;
  if (!MODES.includes(mode)) throw new Error(`mode must be one of ${MODES.join(', ')}`);
  const opt = (name) => {
    const i = rest.indexOf(`--${name}`);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  const agent = opt('agent') ?? 'claude';
  if (!AGENTS.includes(agent)) throw new Error(`--agent must be one of ${AGENTS.join(', ')}`);
  return { mode, agent, detach: rest.includes('--detach'), session: opt('session'), project: opt('project') };
}

/**
 * Session id and project root from each platform's hook input (hook docs, checked 2026-11-23).
 * - Claude, Codex: session_id, cwd; Claude also sets CLAUDE_PROJECT_DIR.
 * - Cursor: every hook carries conversation_id and workspace_roots, but only sessionStart has
 *   session_id, so conversation_id is the id both hooks share. CURSOR_PROJECT_DIR is the root.
 * - Copilot: sessionId and cwd (camelCase) on sessionStart and agentStop.
 * - Gemini: session_id and cwd in the common input; GEMINI_PROJECT_DIR is the root.
 */
export function normalizeInput(agent, input, env, cwd) {
  const ids =
    agent === 'cursor' ? [input.conversation_id, input.session_id]
    : agent === 'copilot' ? [input.sessionId, input.session_id]
    : [input.session_id, input.sessionId, input.conversation_id];
  const sessionId = ids.find(Boolean) ?? env.GEMINI_SESSION_ID ?? 'default';
  const projectDir =
    env.CLAUDE_PROJECT_DIR ||
    (agent === 'cursor' ? env.CURSOR_PROJECT_DIR : '') ||
    (agent === 'gemini' ? env.GEMINI_PROJECT_DIR : '') ||
    input.cwd ||
    input.workspace_roots?.[0] ||
    cwd;
  return { sessionId: String(sessionId), projectDir };
}

/** JSON line to print for this agent, or null for silence. */
export function formatOutput(agent, output) {
  if (!output) return null;
  if (output.decision === 'block') {
    // Cursor's native stop hook continues the agent with followup_message; the others accept decision/reason.
    return JSON.stringify(agent === 'cursor' ? { followup_message: output.reason } : { decision: 'block', reason: output.reason });
  }
  if (output.systemMessage && ['claude', 'codex', 'gemini'].includes(agent)) return JSON.stringify({ systemMessage: output.systemMessage });
  return null;
}

/**
 * How to point the user at a full scan from this agent. Claude Code and Codex share the plugin's
 * hooks.json, which passes no --agent, so Codex arrives here as 'claude': the hint must fit both.
 */
export function scanHint(agent) {
  return agent === 'claude' || agent === 'codex' ? 'the stretchproof scan skill (/stretchproof:scan in Claude Code)' : 'the stretchproof-scan skill';
}

/**
 * Create `path` as a folder only this user can use, or check that an existing one is. The temp dir is
 * shared on Linux, and mkdir's mode only applies to a new folder: another user could have created
 * ours first, or left a symlink there, to read the state or redirect our writes. Throws when the
 * folder is a symlink or someone else's (the guard then stays silent); tightens a loose mode.
 */
function privateDir(path) {
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const uid = process.getuid?.();
  const st = lstatSync(path);
  if (!st.isDirectory() || (uid !== undefined && st.uid !== uid)) throw new Error(`${path} is not a private directory owned by this user`);
  if (uid !== undefined && st.mode & 0o077) chmodSync(path, 0o700);
}

/** The host's plugin data dir when it provides one, else a private per-user temp dir. */
export function guardDataDir(env, agent, root = tmpdir()) {
  if (env.CLAUDE_PLUGIN_DATA || env.PLUGIN_DATA) return env.CLAUDE_PLUGIN_DATA || env.PLUGIN_DATA;
  const base = join(root, `stretchproof-guard-${process.getuid?.() ?? 'user'}`);
  privateDir(base);
  const dir = join(base, agent);
  privateDir(dir);
  return dir;
}
