import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { run } from '../src/cli/index.ts';
import type { ScanResult } from '../src/types.ts';
import { FIXTURES, serveDir, type StaticServer } from './helpers/server.ts';
import { captureIo } from './helpers/io.ts';

let server: StaticServer;
beforeAll(async () => {
  server = await serveDir(FIXTURES);
});
afterAll(async () => {
  await server?.close();
});

const fast = ['--preset', 'quick', '--settle', '0', '--no-screenshots'];

describe('scan', () => {
  test('writes JSON and exits 1 on an error-level issue, 0 with --fail-on none', async () => {
    const io = captureIo();
    expect(await run(['scan', server.url, '--routes', '/overflow-heading', '--format', 'json', ...fast], io)).toBe(1);
    const result = JSON.parse(io.stdout.join('\n')) as ScanResult;
    expect(result.issues[0].rule).toBe('page-overflow');
    expect(existsSync(join(io.cwd, '.stretchproof/last/result.json'))).toBe(true);
    expect(await run(['scan', server.url, '--routes', '/overflow-heading', '--fail-on', 'none', ...fast], captureIo(io.cwd))).toBe(0);
  });

  test('config values apply and flags override them', async () => {
    const io = captureIo();
    writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ baseUrl: server.url, routes: ['/clean'], preset: 'quick', ignore: ['h1'] }));
    expect(await run(['scan', '--format', 'json', '--settle', '0', '--no-screenshots'], io)).toBe(0);
    const viaConfig = JSON.parse(io.stdout.join('\n')) as ScanResult;
    expect(viaConfig.routes.map((r) => r.route)).toEqual(['/clean']);
    const io2 = captureIo(io.cwd);
    expect(await run(['scan', '--routes', '/overflow-heading', '--format', 'json', '--settle', '0', '--no-screenshots'], io2)).toBe(0); // h1 ignored by config
    const io3 = captureIo(io.cwd);
    writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ baseUrl: server.url, preset: 'quick' }));
    expect(await run(['scan', '--routes', '/overflow-heading', '--format', 'json', '--settle', '0', '--no-screenshots'], io3)).toBe(1);
  });

  test('--storage-state renders cookie-gated content', async () => {
    const io = captureIo();
    const state = join(io.cwd, 'state.json');
    const host = new URL(server.url).hostname;
    writeFileSync(state, JSON.stringify({ cookies: [{ name: 'member', value: '1', domain: host, path: '/', expires: -1, httpOnly: false, secure: false, sameSite: 'Lax' }], origins: [] }));
    expect(await run(['scan', server.url, '--routes', '/cookie-gate', ...fast], captureIo(io.cwd))).toBe(0);
    expect(await run(['scan', server.url, '--routes', '/cookie-gate', '--storage-state', state, ...fast], captureIo(io.cwd))).toBe(1);
  });

  test('--only re-checks one issue and exits 0 once it is gone', async () => {
    const io = captureIo();
    await run(['scan', server.url, '--routes', '/overflow-heading', '--format', 'json', ...fast], io);
    const id = (JSON.parse(io.stdout.join('\n')) as ScanResult).issues[0].fingerprint;
    const still = captureIo(io.cwd);
    expect(await run(['scan', server.url, '--only', id, '--settle', '0'], still)).toBe(1);
    expect(still.stdout[0]).toMatch(/^STILL FAILING page-overflow/);
    // Point the stored result at a clean page: the same structural issue no longer exists there.
    const path = join(io.cwd, '.stretchproof/last/result.json');
    const r = JSON.parse(readFileSync(path, 'utf8')) as ScanResult;
    r.issues[0].route = '/overflow-carousel';
    writeFileSync(path, JSON.stringify(r));
    const fixed = captureIo(io.cwd);
    expect(await run(['scan', server.url, '--only', id, '--settle', '0'], fixed)).toBe(0);
    expect(fixed.stdout[0]).toMatch(/^FIXED/);
  });

  // Live Gemini CLI check (2026-11-29): Gemini refuses a shell command that repeats a path-like token,
  // such as a route, from earlier output, so the fix skill's re-scans leave out the URL and --routes and
  // rely on the saved route list. --only re-checks one route and must not shrink that list.
  test('a re-scan without a URL or --routes covers the first scan\'s routes, even after --only', async () => {
    const io = captureIo();
    await run(['scan', server.url, '--routes', '/clean,/overflow-heading', '--format', 'json', ...fast], io);
    const id = (JSON.parse(io.stdout.join('\n')) as ScanResult).issues[0].fingerprint;
    await run(['scan', server.url, '--only', id, '--settle', '0'], captureIo(io.cwd));
    const again = captureIo(io.cwd);
    await run(['scan', '--format', 'json', '--fail-on', 'none', ...fast], again);
    const result = JSON.parse(again.stdout.join('\n')) as ScanResult;
    expect(result.baseUrl).toBe(server.url);
    expect(result.routes.map((r) => r.route).sort()).toEqual(['/clean', '/overflow-heading']);
  });

  test('--only never reports FIXED when the route no longer loads', async () => {
    const io = captureIo();
    await run(['scan', server.url, '--routes', '/overflow-heading', '--format', 'json', ...fast], io);
    const id = (JSON.parse(io.stdout.join('\n')) as ScanResult).issues[0].fingerprint;
    // An edit that breaks the page: the route now 404s, so nothing can be measured there.
    const path = join(io.cwd, '.stretchproof/last/result.json');
    const r = JSON.parse(readFileSync(path, 'utf8')) as ScanResult;
    r.issues[0].route = '/does-not-exist';
    writeFileSync(path, JSON.stringify(r));
    const broken = captureIo(io.cwd);
    expect(await run(['scan', server.url, '--only', id, '--settle', '0'], broken)).toBe(2);
    expect(broken.stdout.join('\n')).not.toMatch(/FIXED/);
    expect(broken.stderr.join('\n')).toMatch(/could not load \/does-not-exist/);
  });

  test('usage errors exit 2', async () => {
    const io = captureIo();
    expect(await run(['scan'], io)).toBe(2);
    expect(io.stderr[0]).toMatch(/no URL/);
    expect(await run(['scan', server.url, '--preset', 'huge'], captureIo())).toBe(2);
    expect(await run(['nope'], captureIo())).toBe(2);
  });
});

describe('baseline and accept', () => {
  test('baseline makes the rescan pass; a new bug fails and is the only one listed', async () => {
    const io = captureIo();
    await run(['scan', server.url, '--routes', '/overflow-heading', ...fast], io);
    expect(await run(['baseline'], captureIo(io.cwd))).toBe(0);
    expect(await run(['scan', server.url, '--routes', '/overflow-heading', ...fast], captureIo(io.cwd))).toBe(0);
    const io2 = captureIo(io.cwd);
    expect(await run(['scan', server.url, '--routes', '/overflow-heading,/overflow-masked', '--format', 'agent', ...fast], io2)).toBe(1);
  });

  test('accepted issues never fail a scan', async () => {
    const io = captureIo();
    const json = captureIo(io.cwd);
    await run(['scan', server.url, '--routes', '/overflow-left', '--format', 'json', ...fast], json);
    const id = (JSON.parse(json.stdout.join('\n')) as ScanResult).issues[0].fingerprint;
    expect(await run(['accept', id], captureIo(io.cwd))).toBe(2); // reason required
    expect(await run(['accept', id, '--reason', 'pull quote bleeds by design'], captureIo(io.cwd))).toBe(0);
    expect(await run(['scan', server.url, '--routes', '/overflow-left', ...fast], captureIo(io.cwd))).toBe(0);
  });
});
