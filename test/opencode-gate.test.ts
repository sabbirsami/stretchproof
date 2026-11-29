import { afterAll, describe, expect, test } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGate, editTargets } from '../plugin/scripts/opencode-gate.mjs';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
function project(config?: object): string {
  const d = mkdtempSync(join(tmpdir(), 'sp-gate-'));
  dirs.push(d);
  writeFileSync(join(d, 'index.html'), '<h1>hi</h1>');
  writeFileSync(join(d, 'styles.css'), 'h1{}');
  if (config) writeFileSync(join(d, 'stretchproof.config.json'), JSON.stringify(config));
  return d;
}

type Hooks = Record<string, (input: any, output?: any) => Promise<void>>;
const S = 'ses_1';
const before = (g: Hooks, tool: string, args: object, sessionID = S) => g['tool.execute.before']({ tool, sessionID, callID: 'c' }, { args });
const after = (g: Hooks, tool: string, args: object, sessionID = S) => g['tool.execute.after']({ tool, sessionID, callID: 'c', args }, { title: '', output: '', metadata: {} });
const save = (root: string, id: string, ...files: string[]) => run(['checkpoint', 'save', id, ...files], captureIo(root));

describe('checkpoint gate', () => {
  test('stays out of the way until the fix skill is in use', async () => {
    const root = project();
    const g = createGate(root) as Hooks;
    await expect(before(g, 'edit', { filePath: join(root, 'index.html') })).resolves.toBeUndefined();
  });

  test.each([
    ['the /stretchproof-fix command', (g: Hooks) => g['command.execute.before']({ command: 'stretchproof-fix', sessionID: S, arguments: '' })],
    ['the skill tool', (g: Hooks) => before(g, 'skill', { name: 'stretchproof-fix' })],
    ['reading SKILL.md', (g: Hooks) => before(g, 'read', { filePath: '/p/.agents/skills/stretchproof-fix/SKILL.md' })],
    ['running the fix skill script (quoted path)', (g: Hooks) => before(g, 'bash', { command: 'node "/p/.agents/skills/stretchproof-fix/scripts/sp.mjs" scan http://localhost:4173' })],
  ])('after %s, an edit needs a checkpoint first', async (_, activate) => {
    const root = project();
    const g = createGate(root) as Hooks;
    await activate(g);
    const err = await before(g, 'edit', { filePath: join(root, 'index.html') }).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/^stretchproof: save a checkpoint before editing index\.html/);
    expect((err as Error).message).toContain(`node "${join(root, '.agents/skills/stretchproof-fix/scripts/sp.mjs')}" checkpoint save fix-1 index.html`);
    expect(await save(root, 'fix-1', 'index.html')).toBe(0);
    await expect(before(g, 'edit', { filePath: join(root, 'index.html') })).resolves.toBeUndefined();
    // Another file still needs its own checkpoint, and the suggestion moves on to fix-2.
    await expect(before(g, 'write', { path: 'styles.css' })).rejects.toThrow(/checkpoint save fix-2 styles\.css/);
  });

  test('a checkpoint saved before the fix started does not count', async () => {
    const root = project();
    expect(await save(root, 'old', 'index.html')).toBe(0);
    let t = Date.now() + 10_000;
    const g = createGate(root, { now: () => t++ }) as Hooks;
    await before(g, 'skill', { name: 'stretchproof-fix' });
    await expect(before(g, 'edit', { filePath: 'index.html' })).rejects.toThrow(/save a checkpoint before editing index\.html/);
  });

  test('patches name every file they touch', async () => {
    const root = project();
    const g = createGate(root) as Hooks;
    await before(g, 'skill', { name: 'stretchproof-fix' });
    await save(root, 'fix-1', 'index.html');
    const patchText = '*** Begin Patch\n*** Update File: index.html\n@@\n-a\n+b\n*** Add File: src/new.css\n+a{}\n*** End Patch';
    expect(editTargets('patch', { patchText })).toEqual(['index.html', 'src/new.css']);
    await expect(before(g, 'patch', { patchText })).rejects.toThrow(/before editing src\/new\.css/);
  });

  test('ignores files outside the project, generated folders and non-source files', async () => {
    const root = project();
    const g = createGate(root) as Hooks;
    await before(g, 'skill', { name: 'stretchproof-fix' });
    for (const p of ['/etc/hosts.css', join(root, '..', 'other.css'), 'node_modules/x/a.css', 'README.md', '.stretchproof/notes.md']) {
      await expect(before(g, 'write', { filePath: p })).resolves.toBeUndefined();
    }
  });

  test('a `checkpoint start` from this OpenCode session activates it; a stale one does not', async () => {
    const root = project();
    mkdirSync(join(root, '.stretchproof'), { recursive: true });
    writeFileSync(join(root, '.stretchproof', 'fix-session.json'), JSON.stringify({ startedAt: new Date(Date.now() - 3_600_000).toISOString() }));
    const g = createGate(root) as Hooks;
    await expect(before(g, 'edit', { filePath: 'index.html' })).resolves.toBeUndefined(); // stale: an earlier, unfinished run
    writeFileSync(join(root, '.stretchproof', 'fix-session.json'), JSON.stringify({ startedAt: new Date(Date.now() + 1000).toISOString() }));
    await expect(before(g, 'edit', { filePath: 'index.html' })).rejects.toThrow(/save a checkpoint/);
  });

  test('`checkpoint clear` ends the fix for the session; other sessions are separate', async () => {
    const root = project();
    const g = createGate(root) as Hooks;
    await before(g, 'skill', { name: 'stretchproof-fix' });
    await expect(before(g, 'edit', { filePath: 'index.html' }, 'ses_2')).resolves.toBeUndefined();
    await after(g, 'bash', { command: 'node .agents/skills/stretchproof-fix/scripts/sp.mjs checkpoint clear' });
    await expect(before(g, 'edit', { filePath: 'index.html' })).resolves.toBeUndefined();
  });

  test('STRETCHPROOF_GUARD=off turns it off', () => {
    expect(createGate(project(), { env: { STRETCHPROOF_GUARD: 'off' } })).toEqual({});
  });
});

describe('dev server gate', () => {
  const local = { baseUrl: 'http://localhost:4173' };

  async function active(config: object | undefined, up: boolean) {
    const calls: string[] = [];
    const g = createGate(project(config), { reachable: async (u: string) => (calls.push(u), up) }) as Hooks;
    await before(g, 'skill', { name: 'stretchproof-fix' });
    return { g, calls };
  }

  test.each(['npm run dev', 'pnpm dev', 'kill 1234', 'lsof -ti :4173 | xargs kill -9', 'npx kill-port 4173', 'node serve.mjs &', 'npx vite --port 4173', 'cd web && next dev'])(
    'refuses `%s` while the dev server answers',
    async (command) => {
      const { g, calls } = await active(local, true);
      await expect(before(g, 'bash', { command })).rejects.toThrow(/the dev server at http:\/\/localhost:4173 is already running/);
      expect(calls).toEqual(['http://localhost:4173']);
    },
  );

  test.each(['grep "npm run dev" package.json', 'cat vite.config.ts', 'npx vite build', 'npm run build', 'curl -s http://localhost:4173', 'node .agents/skills/stretchproof-fix/scripts/sp.mjs scan'])(
    'allows `%s`',
    async (command) => {
      const { g } = await active(local, true);
      await expect(before(g, 'shell', { command })).resolves.toBeUndefined();
    },
  );

  test('starting a server is fine when none answers, and so is stopping the one it started', async () => {
    let up = false;
    const g = createGate(project(local), { reachable: async () => up }) as Hooks;
    await before(g, 'skill', { name: 'stretchproof-fix' });
    await expect(before(g, 'bash', { command: 'npm run dev &' })).resolves.toBeUndefined();
    up = true; // the server it started is now answering
    await expect(before(g, 'bash', { command: 'npm run dev' })).rejects.toThrow(/already running/);
    await expect(before(g, 'bash', { command: 'kill %1' })).resolves.toBeUndefined();
  });

  // Live OpenCode run (2026-11-29, gemini-3.1-flash-lite): with the project's server down, the gate let
  // `pkill -f serve.mjs` through, and it stopped the dev servers of five other projects. Name-matching
  // kills are refused for the whole fix, whatever the server's state; a PID kill of its own server is not.
  test.each(['pkill -f serve.mjs', 'killall node', 'pkill -f serve.mjs && PORT=4185 node serve.mjs &'])('refuses `%s` during a fix even when no server answers', async (command) => {
    let up = false;
    const g = createGate(project(local), { reachable: async () => up }) as Hooks;
    await before(g, 'skill', { name: 'stretchproof-fix' });
    await expect(before(g, 'bash', { command: 'npm run dev &' })).resolves.toBeUndefined(); // it started this one
    await expect(before(g, 'bash', { command })).rejects.toThrow(/stretchproof: pkill and killall stop every matching process/);
    await expect(before(g, 'bash', { command: 'kill 4242' })).resolves.toBeUndefined();
    up = true;
    await expect(before(g, 'bash', { command })).rejects.toThrow(/pkill and killall/);
  });

  test('outside a fix, and for a non-local URL, it never interferes or makes a request', async () => {
    const calls: string[] = [];
    const idle = createGate(project(local), { reachable: async (u: string) => (calls.push(u), true) }) as Hooks;
    await expect(before(idle, 'bash', { command: 'npm run dev' })).resolves.toBeUndefined();
    const { g, calls: remoteCalls } = await active({ baseUrl: 'https://example.com' }, true);
    await expect(before(g, 'bash', { command: 'npm run dev' })).resolves.toBeUndefined();
    expect([...calls, ...remoteCalls]).toEqual([]);
  });
});
