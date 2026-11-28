// `stretchproof setup <agent>`: install the portable skills and each agent's native integration files
// into a project, update them in place, or remove them, without the user editing config by hand.
// Formats follow each platform's documentation as checked on 2026-11-23 (see docs/AI-AGENTS.md).
import { cpSync, existsSync, mkdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SETUP_AGENTS = ['claude', 'codex', 'cursor', 'copilot', 'gemini', 'opencode', 'generic'] as const;
export type Agent = (typeof SETUP_AGENTS)[number];
export const SKILL_NAMES = ['stretchproof-scan', 'stretchproof-fix'] as const;

const GUARD = '.agents/skills/stretchproof-fix/scripts/guard.mjs';
const GUARD_MARK = 'stretchproof-fix/scripts/guard.mjs';
const FILE_MARK = 'Installed by stretchproof setup';
const HOOK_AGENTS: Agent[] = ['cursor', 'copilot', 'gemini'];

export interface SetupOptions {
  project: string;
  agent: Agent;
  /** Install skills for the current user (~/.agents/skills) instead of the project. No hooks or commands. */
  user?: boolean;
  /** Set false to skip the automatic guard hooks. */
  guard?: boolean;
  remove?: boolean;
  dryRun?: boolean;
  /** Overwrite files with our names that stretchproof did not install. */
  force?: boolean;
  home?: string;
  skillsSource?: string;
}
export interface Change {
  action: 'write' | 'remove' | 'skip';
  path: string;
  note?: string;
}
export interface SetupResult {
  changes: Change[];
  next: string[];
}

/** The skills folder shipped in the npm package (or the repo when running from source). */
export function bundledSkillsDir(from = fileURLToPath(import.meta.url)): string {
  for (let dir = dirname(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'skills', 'stretchproof-fix', 'SKILL.md'))) return join(dir, 'skills');
    if (dirname(dir) === dir) throw new Error('bundled skills not found; reinstall stretchproof');
  }
}

const read = (path: string) => {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
};
const isOurSkill = (dir: string) => /\n {2}author: stretchproof\n/.test(read(join(dir, 'SKILL.md')) ?? '');
const isOurFile = (path: string) => {
  const text = read(path) ?? '';
  return text.includes(FILE_MARK) || text.includes(GUARD_MARK); // JSON files carry no comment, but do carry our guard path
};
const isOurHook = (entry: unknown) => JSON.stringify(entry).includes(GUARD_MARK);

function readJsonFile(path: string): Record<string, any> {
  const text = read(path);
  if (text === null) return {};
  try {
    const value = JSON.parse(text);
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch {
    // fall through
  }
  throw new Error(`${path} is not valid JSON; fix it by hand or pass --no-guard`);
}

const guardCmd = (mode: string, agent: string, detach = false) => `node ${GUARD} ${mode} --agent ${agent}${detach ? ' --detach' : ''}`;

/** Remove our entries from each event list, optionally append fresh ones, drop lists that end up empty. */
function mergeEvents(hooks: Record<string, unknown[]>, ours: Record<string, unknown>, add: boolean): Record<string, unknown[]> {
  const out: Record<string, unknown[]> = { ...hooks };
  for (const [event, entry] of Object.entries(ours)) {
    const kept = (out[event] ?? []).filter((e) => !isOurHook(e));
    if (add) kept.push(entry);
    if (kept.length) out[event] = kept;
    else delete out[event];
  }
  return out;
}

interface FileEdit {
  path: string;
  /** New content, or null to delete the file. */
  content: string | null;
  /** Only touch the file if it is ours (or absent); otherwise skip unless --force. */
  owned?: boolean;
}

function hookEdits(project: string, agent: Agent, add: boolean): FileEdit[] {
  if (agent === 'cursor') {
    // https://cursor.com/docs/agent/hooks: project hooks run from the project root; timeout in seconds.
    const path = join(project, '.cursor', 'hooks.json');
    const cur = readJsonFile(path);
    const hooks = mergeEvents(cur.hooks ?? {}, {
      sessionStart: { command: guardCmd('session-start', 'cursor', true), timeout: 10 },
      stop: { command: guardCmd('stop', 'cursor'), timeout: 90, loop_limit: 2 },
    }, add);
    if (!add && !existsSync(path)) return [];
    const next = { ...cur, version: cur.version ?? 1, hooks };
    // On removal, a file left with only {version, hooks: {}} says nothing: delete it.
    const empty = !add && !Object.keys(hooks).length && Object.keys(next).every((k) => k === 'version' || k === 'hooks');
    return [{ path, content: empty ? null : `${JSON.stringify(next, null, 2)}\n` }];
  }
  if (agent === 'copilot') {
    // https://docs.github.com/en/copilot/reference/hooks-reference: .github/hooks/*.json, timeoutSec in seconds.
    const path = join(project, '.github', 'hooks', 'stretchproof.json');
    const entry = (mode: string, detach: boolean, timeoutSec: number) => {
      const cmd = guardCmd(mode, 'copilot', detach);
      return { type: 'command', bash: cmd, powershell: cmd, cwd: '.', timeoutSec };
    };
    const body = { version: 1, hooks: { sessionStart: [entry('session-start', true, 10)], agentStop: [entry('stop', false, 90)] } };
    return [{ path, content: add ? `${JSON.stringify(body, null, 2)}\n` : null, owned: true }];
  }
  if (agent === 'gemini') {
    // https://geminicli.com/docs/hooks/reference/: settings.json hooks, timeout in milliseconds.
    const path = join(project, '.gemini', 'settings.json');
    const cur = readJsonFile(path);
    const hook = (mode: string, detach: boolean, timeout: number) => ({
      hooks: [{ name: 'stretchproof-guard', type: 'command', command: `node "$GEMINI_PROJECT_DIR/${GUARD}" ${mode} --agent gemini${detach ? ' --detach' : ''}`, timeout }],
    });
    const hooks = mergeEvents(cur.hooks ?? {}, { SessionStart: hook('session-start', true, 10_000), AfterAgent: hook('stop', false, 90_000) }, add);
    if (!add && !existsSync(path)) return [];
    const next: Record<string, unknown> = { ...cur, hooks };
    if (!Object.keys(hooks).length) delete next.hooks;
    return [{ path, content: !add && !Object.keys(next).length ? null : `${JSON.stringify(next, null, 2)}\n` }];
  }
  return [];
}

// OpenCode has no hook that can make the agent keep working after a turn, so it gets no guard.
// It does let a plugin refuse a tool call before it runs, which is what the checkpoint gate needs.
// Local plugins: .opencode/plugins/*.js (https://opencode.ai/docs/plugins/, "Discover", checked 2026-11-29;
// loading confirmed with OpenCode 1.19.3). Every export of a plugin file is taken as a plugin, so the
// file exports one function; the logic lives in the fix skill's scripts, next to the CLI resolver.
const OPENCODE_PLUGIN = `// ${FILE_MARK}: the stretchproof checkpoint gate for OpenCode.
// While the stretchproof-fix skill runs, it refuses edits to files with no checkpoint and dev-server
// restarts. Re-run \`stretchproof setup opencode\` to update; add --no-guard or --remove to take it out.
export const StretchproofCheckpointGate = async () => {
  const root = new URL('../../', import.meta.url);
  try {
    const { fileURLToPath } = await import('node:url');
    const { createGate } = await import(new URL('.agents/skills/stretchproof-fix/scripts/opencode-gate.mjs', root).href);
    return createGate(fileURLToPath(root));
  } catch {
    return {}; // the skill was removed: stay out of the way
  }
};
`;

function pluginEdits(project: string, agent: Agent, add: boolean): FileEdit[] {
  if (agent !== 'opencode') return [];
  return [{ path: join(project, '.opencode', 'plugins', 'stretchproof.js'), content: add ? OPENCODE_PLUGIN : null, owned: true }];
}

const COMMANDS = {
  scan: {
    description: 'Audit responsive layout at every screen width and write a report (no code changes)',
    prompt: "Use the stretchproof-scan skill to audit this project's responsive layout.",
  },
  fix: {
    description: 'Find and fix responsive layout bugs at every screen width, verifying each fix',
    prompt: "Use the stretchproof-fix skill to find and fix this project's responsive layout bugs.",
  },
};

function commandEdits(project: string, agent: Agent, add: boolean): FileEdit[] {
  if (agent === 'gemini') {
    // https://geminicli.com/docs/cli/custom-commands/: .gemini/commands/stretchproof/scan.toml → /stretchproof:scan
    return Object.entries(COMMANDS).map(([name, c]) => ({
      path: join(project, '.gemini', 'commands', 'stretchproof', `${name}.toml`),
      content: add ? `# ${FILE_MARK}. Re-run it to update; stretchproof setup gemini --remove deletes this file.\ndescription = "${c.description}"\nprompt = """\n${c.prompt}\nArguments (URL, --routes, --preset), if any: {{args}}\n"""\n` : null,
      owned: true,
    }));
  }
  if (agent === 'opencode') {
    // https://opencode.ai/docs/commands/: .opencode/commands/<name>.md → /<name>
    return Object.entries(COMMANDS).map(([name, c]) => ({
      path: join(project, '.opencode', 'commands', `stretchproof-${name}.md`),
      content: add ? `---\ndescription: ${c.description}\n---\n${c.prompt}\nArguments (URL, --routes, --preset), if any: $ARGUMENTS\n\n<!-- ${FILE_MARK}. Re-run it to update; stretchproof setup opencode --remove deletes this file. -->\n` : null,
      owned: true,
    }));
  }
  return [];
}

const PLUGIN_STEPS: Partial<Record<Agent, string[]>> = {
  claude: [
    'Claude Code installs stretchproof as a plugin (skills and guard hooks). In Claude Code run:',
    '  /plugin marketplace add sabbirsami/stretchproof',
    '  /plugin install stretchproof@stretchproof',
    'Then use /stretchproof:scan or /stretchproof:fix.',
  ],
  codex: [
    'Codex installs stretchproof as a plugin (skills and guard hooks). In a terminal run:',
    '  codex plugin marketplace add sabbirsami/stretchproof',
    '  codex plugin add stretchproof@stretchproof',
    'Start a new Codex session, then review and trust the guard hooks with /hooks.',
  ],
};

function nextSteps(agent: Agent, guard: boolean, user: boolean): string[] {
  const where = user ? '~/.agents/skills' : '.agents/skills';
  const byAgent: Record<string, string[]> = {
    cursor: [
      'Restart Cursor (or the agent CLI). Ask for the stretchproof-scan or stretchproof-fix skill, or type /stretchproof-fix.',
      ...(guard ? ['The guard runs from .cursor/hooks.json once the workspace is trusted.'] : []),
    ],
    copilot: [
      'Copilot CLI, the cloud agent and VS Code agent mode read .agents/skills. In Copilot CLI run /skills reload.',
      ...(guard ? ['Commit .github/hooks/stretchproof.json: the cloud agent reads hooks from the default branch. VS Code hook support is in preview.'] : []),
    ],
    gemini: [
      'In Gemini CLI run /skills reload and /commands reload, then use /stretchproof:scan or /stretchproof:fix.',
      ...(guard ? ['Gemini warns before running new project hooks; approve the stretchproof-guard hooks.'] : []),
    ],
    opencode: [
      'OpenCode loads .agents/skills and .opencode/commands: use /stretchproof-scan or /stretchproof-fix. Restart OpenCode to load them.',
      ...(guard ? ['While the fix skill runs, .opencode/plugins/stretchproof.js refuses edits made without a checkpoint and dev-server restarts.'] : []),
      'The automatic guard is not available in OpenCode; run the scan after UI changes.',
    ],
    generic: [`Any Agent Skills client that reads ${where} can now use stretchproof-scan and stretchproof-fix.`],
  };
  return [...(byAgent[agent] ?? []), ...(user ? [] : ['Commit the new files so your team gets the same setup. Re-run this command to update; add --remove to uninstall.'])];
}

export function setup(o: SetupOptions): SetupResult {
  if (o.agent === 'claude' || o.agent === 'codex') return { changes: [], next: PLUGIN_STEPS[o.agent] ?? [] };
  const add = !o.remove;
  const projectLevel = !o.user;
  const withGuard = o.guard !== false && projectLevel && HOOK_AGENTS.includes(o.agent);
  // Plan every config edit first, so an unparsable file aborts before anything is written.
  const edits: FileEdit[] = [
    // --no-guard on a project that already has the guard is an explicit opt-out: take our hooks out.
    ...(projectLevel && HOOK_AGENTS.includes(o.agent) ? hookEdits(o.project, o.agent, add && withGuard) : []),
    ...(projectLevel ? commandEdits(o.project, o.agent, add) : []),
    // --no-guard also takes the OpenCode checkpoint gate out.
    ...(projectLevel ? pluginEdits(o.project, o.agent, add && o.guard !== false) : []),
  ];
  const changes: Change[] = [];
  const actions: Array<() => void> = [];

  const skillsRoot = o.user ? join(o.home ?? homedir(), '.agents', 'skills') : join(o.project, '.agents', 'skills');
  const source = add ? (o.skillsSource ?? bundledSkillsDir()) : '';
  for (const name of SKILL_NAMES) {
    const dest = join(skillsRoot, name);
    const exists = existsSync(dest);
    if (exists && !isOurSkill(dest) && !o.force) {
      changes.push({ action: 'skip', path: dest, note: 'exists and was not installed by stretchproof (use --force)' });
      continue;
    }
    if (!add) {
      if (exists) {
        changes.push({ action: 'remove', path: dest });
        actions.push(() => rmSync(dest, { recursive: true, force: true }));
      }
      continue;
    }
    changes.push({ action: 'write', path: dest });
    actions.push(() => {
      rmSync(dest, { recursive: true, force: true });
      mkdirSync(dirname(dest), { recursive: true });
      cpSync(join(source, name), dest, { recursive: true });
    });
  }

  for (const e of edits) {
    const exists = existsSync(e.path);
    if (e.owned && exists && !isOurFile(e.path) && !o.force) {
      changes.push({ action: 'skip', path: e.path, note: 'exists and was not installed by stretchproof (use --force)' });
      continue;
    }
    if (e.content === null) {
      if (exists) {
        changes.push({ action: 'remove', path: e.path });
        actions.push(() => rmSync(e.path, { force: true }));
      }
      continue;
    }
    changes.push({ action: 'write', path: e.path });
    actions.push(() => {
      mkdirSync(dirname(e.path), { recursive: true });
      writeFileSync(e.path, e.content!);
    });
  }

  if (!o.dryRun) for (const a of actions) a();
  if (!add && !o.dryRun) {
    // Prune folders left empty by the removal (.agents/skills, .gemini/commands/stretchproof, ...),
    // walking up to the project or home directory. rmdir refuses non-empty folders, so nothing else goes.
    const stop = o.user ? (o.home ?? homedir()) : o.project;
    for (const c of changes) {
      if (c.action !== 'remove') continue;
      for (let dir = dirname(c.path); dir.startsWith(stop) && dir !== stop; dir = dirname(dir)) {
        try {
          rmdirSync(dir);
        } catch {
          break;
        }
      }
    }
  }
  return { changes, next: add ? nextSteps(o.agent, o.agent === 'opencode' ? o.guard !== false && projectLevel : withGuard, Boolean(o.user)) : [] };
}

/** Human-readable summary for the CLI. */
export function renderSetup(result: SetupResult, project: string): string {
  const rel = (p: string) => {
    const r = relative(project, p);
    return (r.startsWith('..') ? p : r).split(sep).join('/');
  };
  const lines = result.changes.map((c) => `${c.action.padEnd(6)} ${rel(c.path)}${c.note ? `  (${c.note})` : ''}`);
  if (!result.changes.length && !result.next.length) lines.push('nothing to do');
  return [...lines, ...(lines.length && result.next.length ? [''] : []), ...result.next].join('\n');
}
