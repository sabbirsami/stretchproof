import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';
import { writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { checkServer } from '../src/cli/doctor.ts';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';
import { FIXTURES, serveDir, type StaticServer } from './helpers/server.ts';

let server: StaticServer;
beforeAll(async () => {
  server = await serveDir(FIXTURES);
});
afterAll(async () => {
  await server?.close();
});

type Check = { name: string; status: string; detail: string };
const byName = (checks: Check[], name: string) => checks.find((c) => c.name === name);

test('passes in a healthy project', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ baseUrl: server.url }));
  expect(await run(['doctor', '--format', 'json'], io)).toBe(0);
  const checks = JSON.parse(io.stdout.join('\n')) as Check[];
  expect(byName(checks, 'node')?.status).toBe('ok');
  expect(byName(checks, 'chromium')?.status).toBe('ok');
  expect(byName(checks, 'config')?.status).toBe('ok');
  expect(byName(checks, 'server')?.status).toBe('ok');
  expect(byName(checks, 'state-dir')?.status).toBe('ok');
});

// Live Gemini CLI check (2026-11-29): `doctor http://localhost:4184` printed the URL back, and Gemini
// then refused every command that contained it (a path-like token seen in earlier output), including the
// fix skill's first scan. A URL the caller typed is not repeated; one from the config or last run still is.
test('doctor does not repeat a URL passed on the command line', async () => {
  const io = captureIo();
  expect(await run(['doctor', server.url], io)).toBe(0);
  const out = io.stdout.join('\n');
  expect(out).toMatch(/✓ server: the URL you passed answered \d{3}/);
  expect(out).not.toContain(server.url);
  const fromConfig = captureIo();
  writeFileSync(join(fromConfig.cwd, 'stretchproof.config.json'), JSON.stringify({ baseUrl: server.url }));
  await run(['doctor'], fromConfig);
  expect(fromConfig.stdout.join('\n')).toContain(`✓ server: ${server.url} answered`);
});

test('fails on an invalid config and says why', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ preset: 'huge' }));
  expect(await run(['doctor'], io)).toBe(1);
  expect(io.stdout.join('\n')).toMatch(/config: preset must be one of/);
});

test('an unreachable server and unknown keys are warnings, not failures', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ colour: 'blue' }));
  expect(await run(['doctor', 'http://127.0.0.1:9', '--format', 'json'], io)).toBe(0);
  const checks = JSON.parse(io.stdout.join('\n')) as Check[];
  expect(byName(checks, 'server')?.status).toBe('warn');
  expect(byName(checks, 'config')).toMatchObject({ status: 'warn', detail: 'unknown key(s): colour' });
});

test('a broken baseline file fails', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.baseline.json'), '{oops');
  expect(await run(['doctor', 'http://127.0.0.1:9'], io)).toBe(1);
  expect(io.stdout.join('\n')).toMatch(/stretchproof\.baseline\.json/);
});

test('leaves no files behind', async () => {
  const io = captureIo();
  await run(['doctor', 'http://127.0.0.1:9'], io);
  const { readdirSync } = await import('node:fs');
  expect(readdirSync(io.cwd)).toEqual([]);
});

describe('server check: redirects and --local-only', () => {
  let redirector: Server;
  let base = '';
  beforeAll(async () => {
    // /a → /b (local, followed); /out → a remote host (never followed); /loop → itself;
    // /handshake sets a cookie and redirects to itself, then answers 200 once the cookie comes back.
    redirector = createServer((req, res) => {
      if (req.url === '/handshake') {
        if (/(^|; )hello=1(;|$)/.test(req.headers.cookie ?? '')) res.writeHead(200).end('ok');
        else res.writeHead(302, { location: '/handshake', 'set-cookie': ['hello=1; Path=/; HttpOnly', 'other=x'] }).end();
        return;
      }
      const to: Record<string, string> = { '/a': '/b', '/out': 'http://example.com/', '/loop': '/loop' };
      const location = to[req.url ?? ''];
      if (location) res.writeHead(302, { location }).end();
      else res.writeHead(200).end('ok');
    });
    await new Promise<void>((r) => redirector.listen(0, '127.0.0.1', r));
    base = `http://127.0.0.1:${(redirector.address() as AddressInfo).port}`;
  });
  afterAll(() => new Promise<void>((r) => redirector.close(() => r())));

  test('follows local redirects and says so', async () => {
    const c = await checkServer(`${base}/a`);
    expect(c).toMatchObject({ status: 'ok' });
    expect(c.detail).toBe(`${base}/a answered 200 after 1 redirect (${base}/a → ${base}/b)`);
  });

  test('never follows a local server to a non-local host', async () => {
    const spy = vi.fn(fetch);
    const c = await checkServer(`${base}/out`, { fetchImpl: spy });
    expect(c).toMatchObject({ status: 'warn', detail: `${base}/out redirects to http://example.com/, which is not local; not followed` });
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await checkServer(`${base}/out`, { localOnly: true })).status).toBe('fail');
  });

  test('--local-only refuses a non-local URL without requesting it', async () => {
    const spy = vi.fn(fetch);
    const c = await checkServer('https://example.com', { localOnly: true, fetchImpl: spy });
    expect(c).toMatchObject({ status: 'fail', detail: 'https://example.com is not a local address (--local-only); nothing was requested' });
    expect(spy).not.toHaveBeenCalled();
    const io = captureIo();
    expect(await run(['doctor', 'https://example.com', '--local-only'], io)).toBe(1);
    expect(io.stdout.join('\n')).toMatch(/✖ server: https:\/\/example\.com is not a local address/);
  });

  test('a remote URL is followed only within its own origin, never into the local network', async () => {
    const answers: Record<string, Response> = {
      'https://staging.example.com/': new Response(null, { status: 301, headers: { location: '/home' } }),
      'https://staging.example.com/home': new Response(null, { status: 302, headers: { location: 'http://192.168.1.1/admin' } }),
    };
    const spy = vi.fn(async (u: string | URL | Request) => answers[String(u)]);
    const c = await checkServer('https://staging.example.com/', { fetchImpl: spy as unknown as typeof fetch });
    expect(c).toMatchObject({ status: 'warn', detail: 'https://staging.example.com/home redirects to another host (http://192.168.1.1/admin); not followed' });
    expect(spy.mock.calls.map((c) => String(c[0]))).toEqual(['https://staging.example.com/', 'https://staging.example.com/home']);
  });

  test('a non-local URL that answers says the guard skips it', async () => {
    const fake = (async () => new Response('ok')) as unknown as typeof fetch;
    expect((await checkServer('https://staging.example.com/', { fetchImpl: fake })).detail).toMatch(/answered 200 \(not local: the guard and --local-only scans skip it\)$/);
  });

  test('sends cookies back on the next hop, so a cookie handshake is not a loop', async () => {
    const c = await checkServer(`${base}/handshake`);
    expect(c).toMatchObject({ status: 'ok', detail: `${base}/handshake answered 200 after 1 redirect (${base}/handshake → ${base}/handshake)` });
  });

  test('stops after a redirect loop', async () => {
    expect(await checkServer(`${base}/loop`)).toMatchObject({ status: 'warn', detail: `${base}/loop redirected more than 5 times` });
  });
});

test('inside the Codex macOS sandbox, doctor says the browser cannot run there', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ baseUrl: server.url }));
  process.env.CODEX_SANDBOX = 'seatbelt';
  try {
    await run(['doctor', '--format', 'json'], io);
  } finally {
    delete process.env.CODEX_SANDBOX;
  }
  const sandbox = byName(JSON.parse(io.stdout.join('\n')) as Check[], 'sandbox');
  expect(sandbox?.status).toBe('fail');
  expect(sandbox?.detail).toMatch(/Chromium cannot run inside the Codex sandbox/);
});

// Live Codex 0.172.0 run (2026-11-29): inside the sandbox the server probe failed, doctor said "Start your
// dev server", and the model tried `npm run dev` although the server was running. Inside a known sandbox
// doctor must not claim the server is down, and must not suggest starting one.
test('inside the Codex sandbox, an unanswered server is not reported as down', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ baseUrl: 'http://127.0.0.1:9' }));
  process.env.CODEX_SANDBOX = 'seatbelt';
  try {
    await run(['doctor', '--format', 'json'], io);
  } finally {
    delete process.env.CODEX_SANDBOX;
  }
  const checks = JSON.parse(io.stdout.join('\n')) as Array<Check & { fix?: string }>;
  const server = byName(checks, 'server') as Check & { fix?: string };
  expect(server.status).toBe('warn');
  expect(server.detail).toMatch(/cannot be checked from inside the sandbox/);
  expect(JSON.stringify(checks)).not.toMatch(/Start your dev server/);
  expect(byName(checks, 'chromium')?.detail).toMatch(/not checked inside the Codex sandbox/);
});
