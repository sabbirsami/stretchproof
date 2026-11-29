import { describe, expect, test } from 'vitest';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as guardLib from '../plugin/scripts/guard-lib.mjs';

// The guard is plain JS; assertions below read optional fields freely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const guard: any = guardLib;

const T0 = 1_800_000_000_000;

function project(withUrl = true) {
  const dir = mkdtempSync(join(tmpdir(), 'sp-guard-'));
  mkdirSync(join(dir, 'app'));
  writeFileSync(join(dir, 'app/page.tsx'), 'export default function Page() { return null }\n');
  writeFileSync(join(dir, 'README.md'), '# readme\n');
  if (withUrl) writeFileSync(join(dir, 'stretchproof.config.json'), JSON.stringify({ baseUrl: 'http://localhost:3999' }));
  return dir;
}

const touch = (dir: string, file: string, ms: number) => utimesSync(join(dir, file), new Date(ms), new Date(ms));

const issue = (over: Record<string, unknown> = {}) => ({
  fingerprint: 'fp1',
  rule: 'page-overflow',
  severity: 'error',
  route: '/',
  message: '<h1> extends 37px past the 360px viewport',
  selector: 'h1.title',
  text: 'Hello world',
  ranges: [[320, 412]],
  source: [{ via: 'search', file: 'app/page.tsx', line: 3 }],
  ...over,
});

const deps = (dir: string, over: Record<string, unknown> = {}) => ({
  now: T0 + 60_000,
  projectDir: dir,
  state: { startedAt: T0, blocks: 0, baseline: { '/': [] }, routes: ['/'] },
  reachable: async () => true,
  scan: async () => ({ routes: [{ route: '/' }], issues: [] }),
  known: [],
  ...over,
});

describe('changed UI files', () => {
  test('README edits are ignored; page edits are recorded', () => {
    const dir = project();
    touch(dir, 'README.md', T0 + 1000);
    touch(dir, 'app/page.tsx', T0 - 1000);
    expect(guard.changedUiFiles(dir, T0)).toEqual([]);
    touch(dir, 'app/page.tsx', T0 + 1000);
    expect(guard.changedUiFiles(dir, T0)).toEqual(['app/page.tsx']);
  });

  test('works inside a git repository too', () => {
    const dir = project();
    execFileSync('git', ['init', '-q'], { cwd: dir });
    touch(dir, 'app/page.tsx', T0 + 1000);
    expect(guard.changedUiFiles(dir, T0)).toEqual(['app/page.tsx']);
  });

  test('routes: page files map to their route, shared files to known routes', () => {
    expect(guard.routesFor(['app/about/page.tsx'], ['/x'])).toEqual(['/about']);
    expect(guard.routesFor(['components/Header.tsx'], ['/about', '/shop'])).toEqual(['/', '/about', '/shop']);
  });

  test('baseline routes: configured routes first, then top-level HTML pages, then framework pages', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sp-guard-'));
    writeFileSync(join(dir, 'index.html'), '<h1>home</h1>');
    writeFileSync(join(dir, 'pricing.html'), '<h1>pricing</h1>');
    expect(guard.pageRoutes(dir, 4)).toEqual(['/', '/pricing.html']);
    writeFileSync(join(dir, 'stretchproof.config.json'), JSON.stringify({ routes: ['/docs', 'https://x.test/a', '/docs'] }));
    expect(guard.pageRoutes(dir, 4)).toEqual(['/', '/docs', '/pricing.html']);
    mkdirSync(join(dir, 'app/about'), { recursive: true });
    writeFileSync(join(dir, 'app/about/page.tsx'), 'export default () => null\n');
    expect(guard.pageRoutes(dir, 4)).toEqual(['/', '/docs', '/pricing.html', '/about']);
    expect(guard.pageRoutes(dir, 2)).toEqual(['/', '/docs']);
  });
});

describe('Stop hook', () => {
  test('no changed UI files: silent and no scan', async () => {
    const dir = project();
    let scanned = false;
    const r = await guard.onStop({}, deps(dir, { changed: [], scan: async () => ((scanned = true), null) }));
    expect(r.output).toBeNull();
    expect(scanned).toBe(false);
  });

  test('no known URL: one hint, then silence', async () => {
    const dir = project(false);
    const first = await guard.onStop({}, deps(dir, { changed: ['app/page.tsx'] }));
    expect(first.output.systemMessage).toMatch(/guard is idle/);
    const second = await guard.onStop({}, deps(dir, { changed: ['app/page.tsx'], state: first.state }));
    expect(second.output).toBeNull();
  });

  test('server down: silent', async () => {
    const r = await guard.onStop({}, deps(project(), { changed: ['app/page.tsx'], reachable: async () => false }));
    expect(r.output).toBeNull();
  });

  // Live Gemini CLI check (2026-11-29): Chromium was missing, every scan exited 2, and the guard stayed
  // silent: baseline empty, no block, nothing to say it was off. A failed scan must be reported once.
  test('a scan that cannot run is reported once, and the edits stay unchecked', async () => {
    const dir = project();
    const failing = { scan: async () => ({ error: 'Chromium is not installed for Playwright. Run: npx playwright install chromium' }) };
    const first = await guard.onStop({}, deps(dir, { changed: ['app/page.tsx'], ...failing }));
    expect(first.output.systemMessage).toMatch(/^stretchproof guard could not check your pages, so it did not block: Chromium is not installed/);
    expect(first.output.systemMessage).toContain('npx playwright install chromium');
    expect(first.state.lastCheckAt).toBeNull();
    const second = await guard.onStop({}, deps(dir, { changed: ['app/page.tsx'], state: first.state, ...failing }));
    expect(second.output).toBeNull();
    // Once scanning works again, the edits made while it failed are still checked.
    const third = await guard.onStop({}, deps(dir, { changed: ['app/page.tsx'], state: second.state, scan: async () => ({ routes: [{ route: '/' }], issues: [issue()] }) }));
    expect(third.output.decision).toBe('block');
  });

  test('scan failures are explained in one actionable line', () => {
    const project = { via: 'project' };
    const npx = { via: 'npx-cache' };
    expect(guard.scanFailure(project, { status: 2, stderr: 'warning: x\nstretchproof: Chromium is not installed for Playwright. Run: npx playwright install chromium\n' })).toBe(
      'Chromium is not installed for Playwright. Run: npx playwright install chromium',
    );
    expect(guard.scanFailure(npx, { status: 1, stderr: 'npm error npx canceled due to missing packages and no YES option: ["stretchproof@0.1.0"]\n' })).toBe(
      'the stretchproof CLI is not installed in this project. Run: npm install --save-dev stretchproof',
    );
    // A CLI found in the npx cache that fails for its own reason says so.
    expect(guard.scanFailure(npx, { status: 2, stderr: 'stretchproof: Chromium is not installed for Playwright.' })).toBe('Chromium is not installed for Playwright.');
    expect(guard.scanFailure(project, { status: null, error: Object.assign(new Error('t'), { code: 'ETIMEDOUT' }) })).toBe('the scan took longer than 75 s.');
    expect(guard.scanFailure(project, { status: null, error: Object.assign(new Error('x'), { code: 'ENOENT' }) })).toBe('the stretchproof CLI could not start (ENOENT).');
    expect(guard.scanFailure(project, { status: 1, stderr: '' })).toBe('the scan exited with code 1.');
    expect(guard.scanFailure(project, { status: 0, stderr: '' })).toBe('the scan printed no readable result.');
  });

  test('a failed scan at session start leaves no baseline', async () => {
    const state = await guard.onSessionStart({ now: T0, projectDir: project(), reachable: async () => true, scan: async () => ({ error: 'boom' }) });
    expect(state.baseline).toEqual({});
    expect(state.routes).toEqual([]);
  });

  test('AE6: changes without new issues are silent', async () => {
    const pre = issue({ fingerprint: 'old' });
    const r = await guard.onStop(
      {},
      deps(project(), {
        changed: ['app/page.tsx'],
        state: { startedAt: T0, blocks: 0, baseline: { '/': [guard.toRef(pre)] }, routes: ['/'] },
        scan: async () => ({ routes: [{ route: '/' }], issues: [pre, issue({ fingerprint: 'n', severity: 'info' })] }),
      }),
    );
    expect(r.output).toBeNull();
    expect(r.state.lastCheckAt).toBe(T0 + 60_000);
  });

  test('a new error blocks with the issue, range and source', async () => {
    const r = await guard.onStop({}, deps(project(), { changed: ['app/page.tsx'], scan: async () => ({ routes: [{ route: '/' }], issues: [issue()] }) }));
    expect(r.output.decision).toBe('block');
    expect(r.output.reason).toContain('page-overflow on / at 320–412px');
    expect(r.output.reason).toContain('likely app/page.tsx:3');
    expect(r.output.reason).toContain('id fp1');
    expect(r.state.blocks).toBe(1);
  });

  // Live Codex run (2026-11-29): the quick check reported "at 320–375px" while the page overflowed up to
  // ~640px (768px was the next width checked). The model scoped its fix to 600px and was blocked again.
  // Say where the issue was last seen failing and the first width that passed.
  test('the block names the first checked width that passed, so the fix covers the gap', async () => {
    const result = { routes: [{ route: '/', widths: [320, 375, 768, 1024, 1440] }], issues: [issue({ ranges: [[320, 375]] })] };
    const r = await guard.onStop({}, deps(project(), { changed: ['app/page.tsx'], scan: async () => result }));
    expect(r.output.reason).toContain('page-overflow on / at 320–375px (passes from 768px; widths in between were not checked)');
  });

  test('accepted or baselined issues never block', async () => {
    const r = await guard.onStop({}, deps(project(), { changed: ['app/page.tsx'], known: [guard.toRef(issue())], scan: async () => ({ issues: [issue()] }) }));
    expect(r.output).toBeNull();
  });

  test('without a route baseline, only issues sourced in edited files count', async () => {
    const elsewhere = issue({ fingerprint: 'x', source: [{ via: 'search', file: 'components/Old.tsx' }] });
    const state = { startedAt: T0, blocks: 0, baseline: {}, routes: [] };
    const r = await guard.onStop({}, deps(project(), { changed: ['app/page.tsx'], state, scan: async () => ({ issues: [elsewhere] }) }));
    expect(r.output).toBeNull();
    const r2 = await guard.onStop({}, deps(project(), { changed: ['app/page.tsx'], state, scan: async () => ({ issues: [elsewhere, issue()] }) }));
    expect(r2.output.decision).toBe('block');
  });

  test('stop_hook_active with budget left still re-checks', async () => {
    const r = await guard.onStop(
      { stop_hook_active: true },
      deps(project(), { changed: ['app/page.tsx'], state: { startedAt: T0, blocks: 1, baseline: { '/': [] } }, scan: async () => ({ issues: [issue()] }) }),
    );
    expect(r.output.decision).toBe('block');
    expect(r.state.blocks).toBe(2);
  });

  test('AE7: after two blocks the stop is allowed once with a note, then silently', async () => {
    const first = await guard.onStop({}, deps(project(), { changed: ['app/page.tsx'], state: { startedAt: T0, blocks: 2 } }));
    expect(first.output.systemMessage).toMatch(/stopped re-checking after 2 blocks/);
    const second = await guard.onStop({}, deps(project(), { changed: ['app/page.tsx'], state: first.state }));
    expect(second.output).toBeNull();
  });
});

describe('hook process', () => {
  test('exits 0 quickly with no state, no URL, no browser', () => {
    const dir = project(false);
    const started = Date.now();
    const r = spawnSync(process.execPath, [join(process.cwd(), 'plugin/scripts/guard.mjs'), 'stop'], {
      input: JSON.stringify({ session_id: 's1', cwd: dir, stop_hook_active: false }),
      env: { ...process.env, CLAUDE_PROJECT_DIR: dir, CLAUDE_PLUGIN_DATA: join(dir, '.data') },
      encoding: 'utf8',
    });
    expect(r.status).toBe(0);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

// Each agent's documented stdin shape, and where it expects the continuation text.
const AGENT_CASES = [
  { agent: 'claude', input: (dir: string, s: string) => ({ session_id: s, cwd: dir }), env: (dir: string) => ({ CLAUDE_PROJECT_DIR: dir }), reason: (o: any) => o.decision === 'block' && o.reason },
  { agent: 'codex', input: (dir: string, s: string) => ({ session_id: s, cwd: dir, hook_event_name: 'Stop' }), env: () => ({}), reason: (o: any) => o.decision === 'block' && o.reason },
  { agent: 'cursor', input: (dir: string, s: string) => ({ conversation_id: s, workspace_roots: [dir], status: 'completed', loop_count: 0 }), env: () => ({}), reason: (o: any) => o.followup_message },
  { agent: 'copilot', input: (dir: string, s: string) => ({ sessionId: s, cwd: dir, stopReason: 'end_turn' }), env: () => ({}), reason: (o: any) => o.decision === 'block' && o.reason },
  { agent: 'gemini', input: () => ({ prompt: 'x', prompt_response: 'y', stop_hook_active: false }), env: (dir: string, s: string) => ({ GEMINI_PROJECT_DIR: dir, GEMINI_SESSION_ID: s }), reason: (o: any) => o.decision === 'block' && o.reason },
] as const;

describe('end to end', () => {
  test.each(AGENT_CASES)('$agent: blocks on a planted overflow in an edited page, then passes once fixed', async (c) => {
    // @ts-ignore - plain ESM build script
    const { buildCli } = await import('../scripts/build.mjs');
    await buildCli();
    const { serveDir } = await import('./helpers/server.ts');
    const dir = mkdtempSync(join(tmpdir(), 'sp-e2e-'));
    const page = (width: string) =>
      `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{margin:0}</style></head><body><h1 class="promo-banner-title" style="width:${width};margin:0">Weekly specials</h1></body></html>`;
    writeFileSync(join(dir, 'index.html'), page('100%'));
    const server = await serveDir(dir);
    writeFileSync(join(dir, 'stretchproof.config.json'), JSON.stringify({ baseUrl: server.url }));
    const session = `e2e-${c.agent}`;
    const base = { ...process.env, CLAUDE_PROJECT_DIR: '', GEMINI_PROJECT_DIR: '', CLAUDE_PLUGIN_DATA: join(dir, '.data'), STRETCHPROOF_BIN: join(process.cwd(), 'dist/cli.js') };
    const env = { ...base, ...c.env(dir, session) };
    // Async spawn: the fixture server lives in this process, so a blocking spawn would starve it.
    const hook = (mode: string) =>
      new Promise<{ status: number | null; stdout: string }>((resolve) => {
        // Codex runs the plugin's own hooks.json, which (like Claude Code's) passes no --agent.
        const agentArgs = c.agent === 'codex' ? [] : ['--agent', c.agent];
        const child = spawn(process.execPath, [join(process.cwd(), 'plugin/scripts/guard.mjs'), mode, ...agentArgs], { env, cwd: tmpdir() });
        let stdout = '';
        child.stdout.on('data', (d) => (stdout += d));
        child.on('close', (status) => resolve({ status, stdout }));
        child.stdin.end(JSON.stringify(c.input(dir, session)));
      });
    try {
      expect((await hook('session-start')).status).toBe(0);
      await new Promise((r) => setTimeout(r, 20));
      writeFileSync(join(dir, 'index.html'), page('560px'));
      const blocked = await hook('stop');
      expect(blocked.status).toBe(0);
      const reason = c.reason(JSON.parse(blocked.stdout));
      expect(reason).toContain('page-overflow on /');
      expect(reason).toContain('index.html');
      // The accept command the message suggests must work as written (live Codex run, 2026-11-29: it
      // failed because the guard's issue was not in .stretchproof/last/result.json).
      const acceptCmd = /`npx stretchproof (accept [^`]+)`/.exec(reason)?.[1];
      expect(acceptCmd).toBeTruthy();
      const id = /\(id ([0-9a-f]+)\)/.exec(reason)![1];
      const args = acceptCmd!.replace('<id>', id).replace('"…"', 'intentional in this test').split(' ').filter(Boolean);
      const accepted = spawnSync(process.execPath, [join(process.cwd(), 'dist/cli.js'), ...args.slice(0, args.indexOf('--reason')), '--reason', 'intentional in this test'], { cwd: dir, encoding: 'utf8' });
      expect(accepted.status, accepted.stderr).toBe(0);
      expect(readFileSync(join(dir, 'stretchproof.accepted.json'), 'utf8')).toContain(id);
      rmSync(join(dir, 'stretchproof.accepted.json'));
      await new Promise((r) => setTimeout(r, 20));
      writeFileSync(join(dir, 'index.html'), page('100%'));
      const passed = await hook('stop');
      expect(passed.status).toBe(0);
      expect(passed.stdout.trim()).toBe('');
    } finally {
      await server.close();
    }
  }, 180_000);

  // A CLI that fails the way a missing Chromium does: the hook must say why, in each agent's note channel.
  test.each(AGENT_CASES)('$agent: a scan that cannot run is reported, not swallowed', async (c) => {
    const { serveDir } = await import('./helpers/server.ts');
    const dir = mkdtempSync(join(tmpdir(), 'sp-noscan-'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><p>ok</p>');
    const server = await serveDir(dir);
    writeFileSync(join(dir, 'stretchproof.config.json'), JSON.stringify({ baseUrl: server.url }));
    const fakeCli = join(dir, 'fake-cli.mjs');
    writeFileSync(fakeCli, "process.stderr.write('stretchproof: Chromium is not installed for Playwright. Run: npx playwright install chromium\\n'); process.exit(2);\n");
    const session = `noscan-${c.agent}`;
    const env = { ...process.env, CLAUDE_PROJECT_DIR: '', GEMINI_PROJECT_DIR: '', CLAUDE_PLUGIN_DATA: join(dir, '.data'), STRETCHPROOF_BIN: fakeCli, ...c.env(dir, session) };
    const agentArgs = c.agent === 'codex' ? [] : ['--agent', c.agent];
    const stop = () =>
      new Promise<string>((resolve) => {
        const child = spawn(process.execPath, [join(process.cwd(), 'plugin/scripts/guard.mjs'), 'stop', ...agentArgs], { env, cwd: tmpdir() });
        let stdout = '';
        child.stdout.on('data', (d) => (stdout += d));
        child.on('close', () => resolve(stdout.trim()));
        child.stdin.end(JSON.stringify(c.input(dir, session)));
      });
    try {
      const out = await stop();
      if (c.agent === 'cursor' || c.agent === 'copilot') {
        expect(out).toBe(''); // these hooks have no channel for a note
      } else {
        expect(JSON.parse(out).systemMessage).toBe(
          'stretchproof guard could not check your pages, so it did not block: Chromium is not installed for Playwright. Run: npx playwright install chromium',
        );
        expect(await stop()).toBe('');
      }
    } finally {
      await server.close();
    }
  }, 30_000);

  test('session-start after compaction or a resume keeps the session state; a fresh start resets it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sp-compact-'));
    const data = join(dir, '.data');
    const file = join(data, 'sessions', 'c1.json');
    mkdirSync(join(data, 'sessions'), { recursive: true });
    const kept = { blocks: 1, startedAt: 123, lastCheckAt: 456, baseline: { '/': [] }, routes: ['/'] };
    writeFileSync(file, JSON.stringify(kept));
    const env = { ...process.env, CLAUDE_PROJECT_DIR: dir, CLAUDE_PLUGIN_DATA: data };
    const start = (source: string) =>
      new Promise<void>((resolve) => {
        const child = spawn(process.execPath, [join(process.cwd(), 'plugin/scripts/guard.mjs'), 'session-start'], { env });
        child.on('close', () => resolve());
        child.stdin.end(JSON.stringify({ session_id: 'c1', cwd: dir, hook_event_name: 'SessionStart', source }));
      });
    await start('compact');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(kept);
    // Live Gemini CLI check (2026-11-29): `gemini --resume` re-ran SessionStart (source "resume") with the
    // same session id, and the new baseline absorbed the issue the agent had introduced before.
    await start('resume');
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual(kept);
    await start('startup');
    const fresh = JSON.parse(readFileSync(file, 'utf8'));
    expect(fresh.blocks).toBe(0);
    expect(fresh.startedAt).toBeGreaterThan(123);
  }, 30_000);

  test('--detach returns at once and the detached baseline lands in the session state', async () => {
    const { serveDir } = await import('./helpers/server.ts');
    const dir = mkdtempSync(join(tmpdir(), 'sp-detach-'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><p>ok</p>');
    const server = await serveDir(dir);
    writeFileSync(join(dir, 'stretchproof.config.json'), JSON.stringify({ baseUrl: server.url }));
    const data = join(dir, '.data');
    const env = { ...process.env, CLAUDE_PROJECT_DIR: '', CLAUDE_PLUGIN_DATA: data, STRETCHPROOF_BIN: join(process.cwd(), 'dist/cli.js') };
    try {
      const started = Date.now();
      await new Promise<void>((resolve) => {
        const child = spawn(process.execPath, [join(process.cwd(), 'plugin/scripts/guard.mjs'), 'session-start', '--agent', 'cursor', '--detach'], { env });
        child.on('close', () => resolve());
        child.stdin.end(JSON.stringify({ conversation_id: 'd1', workspace_roots: [dir] }));
      });
      expect(Date.now() - started).toBeLessThan(2000);
      const file = join(data, 'sessions', 'd1.json');
      const deadline = Date.now() + 60_000;
      let state: any = {};
      while (Date.now() < deadline) {
        state = JSON.parse(readFileSync(file, 'utf8'));
        if (state.routes?.length) break;
        await new Promise((r) => setTimeout(r, 250));
      }
      expect(state.routes).toEqual(['/']);
      expect(state.baseline).toEqual({ '/': [] });
    } finally {
      await server.close();
    }
  }, 90_000);
});
