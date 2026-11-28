import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { audit, changedSince, isCovered, readSession } from '../plugin/scripts/fix-session.mjs';
import { run } from '../src/cli/index.ts';
import type { ScanResult } from '../src/types.ts';
import { captureIo } from './helpers/io.ts';
import { FIXTURES, serveDir, type StaticServer } from './helpers/server.ts';

const dirs: string[] = [];
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});
function project(): string {
  const d = mkdtempSync(join(tmpdir(), 'sp-session-'));
  dirs.push(d);
  return d;
}
function file(root: string, rel: string, mtimeMs: number, body = 'x') {
  const p = join(root, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, body);
  utimesSync(p, mtimeMs / 1000, mtimeMs / 1000);
}
function checkpoint(root: string, id: string, createdAtMs: number, paths: string[]) {
  const dir = join(root, '.stretchproof', 'checkpoints', id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ id, createdAt: new Date(createdAtMs).toISOString(), files: paths.map((path) => ({ path, existed: true })) }));
}
function session(root: string, startedAtMs: number) {
  mkdirSync(join(root, '.stretchproof'), { recursive: true });
  writeFileSync(join(root, '.stretchproof', 'fix-session.json'), JSON.stringify({ startedAt: new Date(startedAtMs).toISOString() }));
}

describe('audit', () => {
  const T0 = Date.parse('2026-11-29T10:00:00Z');

  test('a file is protected only by a checkpoint saved during the session and before the edit', () => {
    const root = project();
    session(root, T0);
    file(root, 'none.css', T0 + 10_000);
    file(root, 'ok.css', T0 + 10_000);
    file(root, 'late.css', T0 + 10_000);
    file(root, 'stale.css', T0 + 10_000);
    file(root, 'slack.css', T0 + 10_000);
    file(root, 'untouched.css', T0 - 10_000);
    checkpoint(root, 'fix-1', T0 + 5_000, ['ok.css']);
    checkpoint(root, 'fix-2', T0 + 20_000, ['late.css']);
    checkpoint(root, 'old', T0 - 5_000, ['stale.css']);
    checkpoint(root, 'fix-3', T0 + 11_000, ['slack.css']); // within the slack for coarse file times

    const a = audit(root, readSession(root)!.startedAtMs);
    expect(a.changed).toEqual(['late.css', 'none.css', 'ok.css', 'slack.css', 'stale.css']);
    expect(a.checkpoints).toBe(3);
    expect(a.unprotected).toEqual([
      { file: 'late.css', reason: expect.stringMatching(/saved after the edit/) },
      { file: 'none.css', reason: 'no checkpoint lists it' },
      { file: 'stale.css', reason: 'no checkpoint lists it' },
    ]);
  });

  test('ignores generated folders, stretchproof output and non-source files', () => {
    const root = project();
    for (const rel of ['node_modules/pkg/a.css', 'dist/app.js', '.next/x.js', 'stretchproof-report/report.html', '.stretchproof/before.json', 'README.md', 'package-lock.json', 'stretchproof.accepted.json']) {
      file(root, rel, T0 + 10_000);
    }
    file(root, 'src/App.tsx', T0 + 10_000);
    expect(changedSince(root, T0).map((c) => c.file)).toEqual(['src/App.tsx']);
  });

  test('honours .gitignore in a git repository', () => {
    const root = project();
    execFileSync('git', ['init', '-q'], { cwd: root });
    writeFileSync(join(root, '.gitignore'), 'generated.css\n');
    file(root, 'generated.css', T0 + 10_000);
    file(root, 'styles.css', T0 + 10_000);
    expect(changedSince(root, T0).map((c) => c.file)).toEqual(['styles.css']);
  });

  test('isCovered needs a checkpoint saved since the given time', () => {
    const root = project();
    checkpoint(root, 'old', T0 - 1, ['a.css']);
    expect(isCovered(root, T0, 'a.css')).toBe(false);
    checkpoint(root, 'fix-1', T0 + 1, ['a.css']);
    expect(isCovered(root, T0, 'a.css')).toBe(true);
    expect(isCovered(root, T0, 'b.css')).toBe(false);
  });
});

const fakeResult = (issues = 0): ScanResult =>
  ({ schemaVersion: 1, tool: { name: 'stretchproof', version: 'test' }, baseUrl: 'http://localhost:1', startedAt: new Date().toISOString(), durationMs: 1, preset: 'quick', routes: [], issues: Array.from({ length: issues }, () => ({})) }) as unknown as ScanResult;

describe('checkpoint start | status | clear', () => {
  test('start keeps the last result and opens a session; clear reports and ends it', async () => {
    const root = project();
    mkdirSync(join(root, '.stretchproof', 'last'), { recursive: true });
    writeFileSync(join(root, '.stretchproof', 'last', 'result.json'), JSON.stringify(fakeResult(2)));

    const start = captureIo(root);
    expect(await run(['checkpoint', 'start'], start)).toBe(0);
    expect(start.stdout[0]).toMatch(/^fix session started: 2 issue\(s\) kept in \.stretchproof\/before\.json/);
    expect(JSON.parse(readFileSync(join(root, '.stretchproof', 'before.json'), 'utf8')).issues).toHaveLength(2);
    expect(readSession(root)).not.toBeNull();
    expect(readFileSync(join(root, '.stretchproof', '.gitignore'), 'utf8')).toBe('*\n');

    const later = Date.now() + 5_000;
    // One file checkpointed first, one edited without a checkpoint.
    writeFileSync(join(root, 'good.css'), 'a{}');
    expect(await run(['checkpoint', 'save', 'fix-1', 'good.css'], captureIo(root))).toBe(0);
    utimesSync(join(root, 'good.css'), later / 1000, later / 1000);
    file(root, 'bad.html', later);

    const status = captureIo(root);
    expect(await run(['checkpoint', 'status'], status)).toBe(3);
    expect(status.stdout.join('\n')).toMatch(/1 checkpoint\(s\), 2 source file\(s\) changed/);
    expect(status.stdout.join('\n')).toMatch(/^UNPROTECTED bad\.html: changed during the fix with no checkpoint saved first/m);
    expect(status.stdout.join('\n')).not.toMatch(/UNPROTECTED good\.css/);

    const clear = captureIo(root);
    expect(await run(['checkpoint', 'clear'], clear)).toBe(0);
    expect(clear.stdout.join('\n')).toMatch(/UNPROTECTED bad\.html/);
    expect(clear.stdout.at(-1)).toBe('checkpoints cleared; fix session ended');
    expect(existsSync(join(root, '.stretchproof', 'fix-session.json'))).toBe(false);
    expect(existsSync(join(root, '.stretchproof', 'checkpoints'))).toBe(false);

    const none = captureIo(root);
    expect(await run(['checkpoint', 'status'], none)).toBe(0);
    expect(none.stdout[0]).toMatch(/^no fix session/);
  });

  test('a clean session says every changed file was checkpointed', async () => {
    const root = project();
    mkdirSync(join(root, '.stretchproof', 'last'), { recursive: true });
    writeFileSync(join(root, '.stretchproof', 'last', 'result.json'), JSON.stringify(fakeResult()));
    await run(['checkpoint', 'start'], captureIo(root));
    writeFileSync(join(root, 'a.css'), 'a{}');
    await run(['checkpoint', 'save', 'fix-1', 'a.css'], captureIo(root));
    const later = Date.now() + 5_000;
    utimesSync(join(root, 'a.css'), later / 1000, later / 1000);
    const io = captureIo(root);
    expect(await run(['checkpoint', 'status'], io)).toBe(0);
    expect(io.stdout.join('\n')).toMatch(/every changed file was checkpointed before it was edited/);
  });

  test('start needs a result to keep', async () => {
    const io = captureIo(project());
    expect(await run(['checkpoint', 'start'], io)).toBe(2);
    expect(io.stderr).toHaveLength(1);
    expect(io.stderr[0]).toMatch(/result\.json not found; run stretchproof scan first/);
  });

  test('checkpoint errors are one line, without a stack trace', async () => {
    const io = captureIo(project());
    expect(await run(['checkpoint', 'save', 'x', '../outside.css'], io)).toBe(2);
    expect(io.stderr).toEqual([expect.stringMatching(/^stretchproof: .*outside the project$/)]);
    const io2 = captureIo(project());
    expect(await run(['checkpoint', 'restore', 'missing'], io2)).toBe(2);
    expect(io2.stderr).toEqual(['stretchproof: no checkpoint named "missing"']);
  });
});

describe('scan --only in a fix session', () => {
  let server: StaticServer;
  beforeAll(async () => {
    server = await serveDir(FIXTURES);
  });
  afterAll(async () => {
    await server?.close();
  });

  async function fixedIssue(root: string): Promise<string> {
    const io = captureIo(root);
    await run(['scan', server.url, '--routes', '/overflow-heading', '--format', 'json', '--preset', 'quick', '--settle', '0', '--no-screenshots'], io);
    const id = (JSON.parse(io.stdout.join('\n')) as ScanResult).issues[0].fingerprint;
    expect(await run(['checkpoint', 'start'], captureIo(root))).toBe(0);
    // Point the kept result at a page without the bug, so the re-check reports FIXED.
    const before = join(root, '.stretchproof', 'before.json');
    const r = JSON.parse(readFileSync(before, 'utf8')) as ScanResult;
    r.issues[0].route = '/overflow-carousel';
    writeFileSync(before, JSON.stringify(r));
    return id;
  }

  test('exits 3 and names the file when an edit had no checkpoint', async () => {
    const root = project();
    const id = await fixedIssue(root);
    file(root, 'styles.css', Date.now() + 5_000);
    const io = captureIo(root);
    expect(await run(['scan', server.url, '--only', id, '--from', '.stretchproof/before.json', '--settle', '0'], io)).toBe(3);
    expect(io.stdout[0]).toMatch(/^FIXED page-overflow/);
    expect(io.stdout[1]).toMatch(/^UNPROTECTED styles\.css: /);

    const json = captureIo(root);
    expect(await run(['scan', server.url, '--only', id, '--from', '.stretchproof/before.json', '--settle', '0', '--format', 'json'], json)).toBe(3);
    expect(JSON.parse(json.stdout.join('\n'))).toMatchObject({ fixed: true, unprotected: [{ file: 'styles.css' }] });
  });

  test('exits 0 when every edit was checkpointed first', async () => {
    const root = project();
    const id = await fixedIssue(root);
    writeFileSync(join(root, 'styles.css'), 'a{}');
    expect(await run(['checkpoint', 'save', 'fix-1', 'styles.css'], captureIo(root))).toBe(0);
    const later = Date.now() + 5_000;
    utimesSync(join(root, 'styles.css'), later / 1000, later / 1000);
    const io = captureIo(root);
    expect(await run(['scan', server.url, '--only', id, '--from', '.stretchproof/before.json', '--settle', '0'], io)).toBe(0);
    expect(io.stdout).toHaveLength(1);
  });

  test('outside a fix session an unprotected edit is only a note', async () => {
    const root = project();
    const id = await fixedIssue(root);
    rmSync(join(root, '.stretchproof', 'fix-session.json'));
    file(root, 'styles.css', Date.now() + 5_000);
    const io = captureIo(root);
    expect(await run(['scan', server.url, '--only', id, '--from', '.stretchproof/before.json', '--settle', '0'], io)).toBe(0);
    expect(io.stderr.join('\n')).toMatch(/note: no checkpoint covers styles\.css/);
  });
});
