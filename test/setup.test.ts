import { describe, expect, test } from 'vitest';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setup } from '../src/cli/setup.ts';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';

const SKILLS = join(process.cwd(), 'skills');
const fresh = () => mkdtempSync(join(tmpdir(), 'sp-setup-'));
/** An existing project: real app files, other agents' config, another skill. */
const existing = () => {
  const dir = fresh();
  cpSync(join(process.cwd(), 'test/fixtures/project-next'), dir, { recursive: true });
  mkdirSync(join(dir, '.agents/skills/team-skill'), { recursive: true });
  writeFileSync(join(dir, '.agents/skills/team-skill/SKILL.md'), '---\nname: team-skill\ndescription: ours\n---\n');
  return dir;
};
const json = (p: string) => JSON.parse(readFileSync(p, 'utf8'));
const write = (p: string, v: unknown) => {
  mkdirSync(join(p, '..'), { recursive: true });
  writeFileSync(p, typeof v === 'string' ? v : JSON.stringify(v, null, 2));
};
const GUARD = '.agents/skills/stretchproof-fix/scripts/guard.mjs';

describe('skills', () => {
  test('fresh project: installs both skills with their scripts', () => {
    const dir = fresh();
    setup({ project: dir, agent: 'generic', skillsSource: SKILLS });
    for (const s of ['stretchproof-scan', 'stretchproof-fix']) expect(existsSync(join(dir, '.agents/skills', s, 'SKILL.md'))).toBe(true);
    for (const f of ['sp.mjs', 'guard.mjs', 'guard-lib.mjs', 'guard-agents.mjs', 'local-url.mjs']) expect(existsSync(join(dir, '.agents/skills/stretchproof-fix/scripts', f))).toBe(true);
    expect(existsSync(join(dir, '.cursor'))).toBe(false);
  });

  test('existing project: other skills and files are untouched', () => {
    const dir = existing();
    const before = readFileSync(join(dir, 'app/page.tsx'), 'utf8');
    setup({ project: dir, agent: 'generic', skillsSource: SKILLS });
    expect(readFileSync(join(dir, '.agents/skills/team-skill/SKILL.md'), 'utf8')).toContain('name: team-skill');
    expect(readFileSync(join(dir, 'app/page.tsx'), 'utf8')).toBe(before);
    expect(readdirSync(join(dir, '.agents/skills')).sort()).toEqual(['stretchproof-fix', 'stretchproof-scan', 'team-skill']);
  });

  test('a foreign skill with our name is skipped unless --force', () => {
    const dir = fresh();
    write(join(dir, '.agents/skills/stretchproof-fix/SKILL.md'), '---\nname: stretchproof-fix\ndescription: someone else\n---\n');
    const r = setup({ project: dir, agent: 'generic', skillsSource: SKILLS });
    expect(r.changes).toContainEqual(expect.objectContaining({ action: 'skip', path: join(dir, '.agents/skills/stretchproof-fix') }));
    expect(readFileSync(join(dir, '.agents/skills/stretchproof-fix/SKILL.md'), 'utf8')).toContain('someone else');
    setup({ project: dir, agent: 'generic', skillsSource: SKILLS, force: true });
    expect(readFileSync(join(dir, '.agents/skills/stretchproof-fix/SKILL.md'), 'utf8')).toContain('author: stretchproof');
  });

  test('re-running updates our skills in place (update path)', () => {
    const dir = fresh();
    setup({ project: dir, agent: 'generic', skillsSource: SKILLS });
    writeFileSync(join(dir, '.agents/skills/stretchproof-fix/scripts/stale.mjs'), 'old');
    setup({ project: dir, agent: 'generic', skillsSource: SKILLS });
    expect(existsSync(join(dir, '.agents/skills/stretchproof-fix/scripts/stale.mjs'))).toBe(false);
  });

  test('--user installs to ~/.agents/skills and writes no hooks', () => {
    const dir = fresh();
    const home = fresh();
    setup({ project: dir, agent: 'cursor', user: true, home, skillsSource: SKILLS });
    expect(existsSync(join(home, '.agents/skills/stretchproof-scan/SKILL.md'))).toBe(true);
    expect(existsSync(join(dir, '.cursor/hooks.json'))).toBe(false);
    expect(existsSync(join(dir, '.agents'))).toBe(false);
  });

  test('--dry-run reports changes and writes nothing', () => {
    const dir = fresh();
    const r = setup({ project: dir, agent: 'gemini', dryRun: true, skillsSource: SKILLS });
    expect(r.changes.filter((c) => c.action === 'write').length).toBeGreaterThan(3);
    expect(readdirSync(dir)).toEqual([]);
  });
});

describe('cursor', () => {
  test('fresh: writes the documented hooks.json shape', () => {
    const dir = fresh();
    setup({ project: dir, agent: 'cursor', skillsSource: SKILLS });
    expect(json(join(dir, '.cursor/hooks.json'))).toEqual({
      version: 1,
      hooks: {
        sessionStart: [{ command: `node ${GUARD} session-start --agent cursor --detach`, timeout: 10 }],
        stop: [{ command: `node ${GUARD} stop --agent cursor`, timeout: 90, loop_limit: 2 }],
      },
    });
  });

  test('existing hooks are kept, ours are added once, and --remove takes only ours', () => {
    const dir = existing();
    const mine = { version: 1, hooks: { stop: [{ command: './audit.sh' }], afterFileEdit: [{ command: './fmt.sh' }] } };
    write(join(dir, '.cursor/hooks.json'), mine);
    setup({ project: dir, agent: 'cursor', skillsSource: SKILLS });
    setup({ project: dir, agent: 'cursor', skillsSource: SKILLS });
    const after = json(join(dir, '.cursor/hooks.json'));
    expect(after.hooks.stop.map((h: { command: string }) => h.command)).toEqual(['./audit.sh', `node ${GUARD} stop --agent cursor`]);
    expect(after.hooks.afterFileEdit).toEqual(mine.hooks.afterFileEdit);
    setup({ project: dir, agent: 'cursor', remove: true, skillsSource: SKILLS });
    expect(json(join(dir, '.cursor/hooks.json'))).toEqual(mine);
    expect(existsSync(join(dir, '.agents/skills/stretchproof-fix'))).toBe(false);
    expect(existsSync(join(dir, '.agents/skills/team-skill'))).toBe(true);
  });

  test('an unparsable hooks.json aborts before anything is written', () => {
    const dir = fresh();
    write(join(dir, '.cursor/hooks.json'), '{ "version": 1, ');
    expect(() => setup({ project: dir, agent: 'cursor', skillsSource: SKILLS })).toThrow(/not valid JSON/);
    expect(readFileSync(join(dir, '.cursor/hooks.json'), 'utf8')).toBe('{ "version": 1, ');
    expect(existsSync(join(dir, '.agents'))).toBe(false);
  });

  test('--no-guard on an installed project removes only the guard hooks', () => {
    const dir = fresh();
    write(join(dir, '.cursor/hooks.json'), { version: 1, hooks: { stop: [{ command: './audit.sh' }] } });
    setup({ project: dir, agent: 'cursor', skillsSource: SKILLS });
    setup({ project: dir, agent: 'cursor', guard: false, skillsSource: SKILLS });
    expect(json(join(dir, '.cursor/hooks.json'))).toEqual({ version: 1, hooks: { stop: [{ command: './audit.sh' }] } });
    expect(existsSync(join(dir, '.agents/skills/stretchproof-fix/SKILL.md'))).toBe(true);
  });

  test('--no-guard installs skills only', () => {
    const dir = fresh();
    setup({ project: dir, agent: 'cursor', guard: false, skillsSource: SKILLS });
    expect(existsSync(join(dir, '.agents/skills/stretchproof-fix/SKILL.md'))).toBe(true);
    expect(existsSync(join(dir, '.cursor/hooks.json'))).toBe(false);
  });

  test('the installed guard runs from the project and exits quickly when nothing is configured', () => {
    const dir = fresh();
    setup({ project: dir, agent: 'cursor', skillsSource: SKILLS });
    const started = Date.now();
    const r = spawnSync(process.execPath, [join(dir, GUARD), 'stop', '--agent', 'cursor'], {
      cwd: dir,
      input: JSON.stringify({ conversation_id: 't', workspace_roots: [dir], status: 'completed', loop_count: 0 }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: '', CLAUDE_PLUGIN_DATA: join(dir, '.data') },
      encoding: 'utf8',
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('');
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

describe('copilot', () => {
  test('writes .github/hooks/stretchproof.json with bash and powershell commands', () => {
    const dir = fresh();
    setup({ project: dir, agent: 'copilot', skillsSource: SKILLS });
    const hooks = json(join(dir, '.github/hooks/stretchproof.json'));
    expect(hooks.version).toBe(1);
    expect(hooks.hooks.agentStop[0]).toEqual({ type: 'command', bash: `node ${GUARD} stop --agent copilot`, powershell: `node ${GUARD} stop --agent copilot`, cwd: '.', timeoutSec: 90 });
    expect(hooks.hooks.sessionStart[0].bash).toBe(`node ${GUARD} session-start --agent copilot --detach`);
  });

  test('other hook files are untouched and --remove deletes only ours', () => {
    const dir = existing();
    write(join(dir, '.github/hooks/team.json'), { version: 1, hooks: {} });
    setup({ project: dir, agent: 'copilot', skillsSource: SKILLS });
    setup({ project: dir, agent: 'copilot', remove: true, skillsSource: SKILLS });
    expect(readdirSync(join(dir, '.github/hooks'))).toEqual(['team.json']);
  });
});

describe('gemini', () => {
  test('merges hooks into existing settings and adds namespaced commands', () => {
    const dir = existing();
    const settings = { theme: 'GitHub', hooks: { AfterAgent: [{ hooks: [{ name: 'other', type: 'command', command: 'x' }] }] } };
    write(join(dir, '.gemini/settings.json'), settings);
    setup({ project: dir, agent: 'gemini', skillsSource: SKILLS });
    setup({ project: dir, agent: 'gemini', skillsSource: SKILLS });
    const after = json(join(dir, '.gemini/settings.json'));
    expect(after.theme).toBe('GitHub');
    expect(after.hooks.AfterAgent).toHaveLength(2);
    expect(after.hooks.AfterAgent[0]).toEqual(settings.hooks.AfterAgent[0]);
    expect(after.hooks.AfterAgent[1].hooks[0]).toEqual({
      name: 'stretchproof-guard',
      type: 'command',
      command: `node "$GEMINI_PROJECT_DIR/${GUARD}" stop --agent gemini`,
      timeout: 90000,
    });
    expect(after.hooks.SessionStart[0].hooks[0].command).toContain('session-start --agent gemini --detach');
    const scan = readFileSync(join(dir, '.gemini/commands/stretchproof/scan.toml'), 'utf8');
    expect(scan).toMatch(/^description = ".+"$/m);
    expect(scan).toMatch(/prompt = """[\s\S]*stretchproof-scan skill[\s\S]*\{\{args\}\}[\s\S]*"""/);
    setup({ project: dir, agent: 'gemini', remove: true, skillsSource: SKILLS });
    expect(json(join(dir, '.gemini/settings.json'))).toEqual(settings);
    expect(existsSync(join(dir, '.gemini/commands/stretchproof'))).toBe(false);
  });
});

describe('opencode', () => {
  test('adds commands, never hooks, and a foreign command file is kept', () => {
    const dir = fresh();
    write(join(dir, '.opencode/commands/stretchproof-fix.md'), 'my own command');
    const r = setup({ project: dir, agent: 'opencode', skillsSource: SKILLS });
    const scan = readFileSync(join(dir, '.opencode/commands/stretchproof-scan.md'), 'utf8');
    expect(scan).toMatch(/^---\ndescription: .+\n---\n/);
    expect(scan).toContain('$ARGUMENTS');
    expect(readFileSync(join(dir, '.opencode/commands/stretchproof-fix.md'), 'utf8')).toBe('my own command');
    expect(r.changes).toContainEqual(expect.objectContaining({ action: 'skip', path: join(dir, '.opencode/commands/stretchproof-fix.md') }));
    expect(r.next.join('\n')).toMatch(/guard is not available in OpenCode/);
  });
});

describe('install then remove leaves a fresh project as it was', () => {
  test.each(['cursor', 'copilot', 'gemini', 'opencode', 'generic'] as const)('%s', (agent) => {
    const dir = fresh();
    setup({ project: dir, agent, skillsSource: SKILLS });
    expect(readdirSync(dir).length).toBeGreaterThan(0);
    setup({ project: dir, agent, remove: true, skillsSource: SKILLS });
    expect(readdirSync(dir)).toEqual([]);
  });

  test('--user removal prunes only empty folders in home', () => {
    const home = fresh();
    mkdirSync(join(home, '.agents/skills/mine'), { recursive: true });
    setup({ project: fresh(), agent: 'generic', user: true, home, skillsSource: SKILLS });
    setup({ project: fresh(), agent: 'generic', user: true, home, remove: true, skillsSource: SKILLS });
    expect(readdirSync(join(home, '.agents/skills'))).toEqual(['mine']);
  });
});

describe('CLI', () => {
  test('claude and codex print the native plugin commands and change nothing', async () => {
    const io = captureIo();
    expect(await run(['setup', 'claude'], io)).toBe(0);
    expect(io.stdout.join('\n')).toContain('/plugin marketplace add sabbirsami/stretchproof');
    const io2 = captureIo(io.cwd);
    expect(await run(['setup', 'codex'], io2)).toBe(0);
    expect(io2.stdout.join('\n')).toContain('codex plugin add stretchproof@stretchproof');
    expect(readdirSync(io.cwd)).toEqual([]);
  });

  test('unknown or missing agent is a usage error', async () => {
    expect(await run(['setup', 'nope'], captureIo())).toBe(2);
    expect(await run(['setup'], captureIo())).toBe(2);
  });

  test('setup cursor from the CLI reports each change', async () => {
    const io = captureIo();
    expect(await run(['setup', 'cursor'], io)).toBe(0);
    const out = io.stdout.join('\n');
    expect(out).toMatch(/write\s+\.agents\/skills\/stretchproof-fix/);
    expect(out).toMatch(/write\s+\.cursor\/hooks\.json/);
  });
});
