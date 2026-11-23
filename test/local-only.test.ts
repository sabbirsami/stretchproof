import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { run } from '../src/cli/index.ts';
import type { ScanResult } from '../src/types.ts';
// @ts-ignore - plain ESM
import { probe } from '../plugin/scripts/guard-lib.mjs';
import { captureIo } from './helpers/io.ts';

const PAGE = '<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><p>ok</p>';
let site: Server;
let elsewhere: Server;
let base = '';
let elsewhereHits = 0;
let elsewhereUrl = '';

beforeAll(async () => {
  // Stands in for "another host": the guard must never be steered to it by a redirect.
  elsewhere = createServer((_req, res) => {
    elsewhereHits++;
    res.end(PAGE);
  });
  await new Promise<void>((r) => elsewhere.listen(0, '127.0.0.1', r));
  elsewhereUrl = `http://127.0.0.1:${(elsewhere.address() as AddressInfo).port}`;
  site = createServer((req, res) => {
    const go = (location: string) => {
      res.writeHead(302, { location });
      res.end();
    };
    if (req.url === '/to-remote') return go('http://stretchproof-remote.invalid/landing');
    if (req.url === '/to-ip') return go('http://169.254.169.254/latest/meta-data');
    if (req.url === '/hop') return go('/hop2');
    if (req.url === '/hop2') return go('http://stretchproof-remote.invalid/second-hop');
    if (req.url === '/local-hop') return go('/final');
    if (req.url === '/elsewhere') return go(elsewhereUrl);
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(req.url === '/final' ? `${PAGE}<img src="https://stretchproof-cdn.invalid/x.png" alt="">` : PAGE);
  });
  await new Promise<void>((r) => site.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(site.address() as AddressInfo).port}`;
});
afterAll(async () => {
  site?.close();
  elsewhere?.close();
});

const scanRoutes = async (routes: string) => {
  const io = captureIo();
  await run(['scan', base, '--routes', routes, '--local-only', '--format', 'json', '--preset', 'quick', '--settle', '0', '--no-screenshots', '--fail-on', 'none'], io);
  return JSON.parse(io.stdout.join('\n')) as ScanResult;
};

describe('scan --local-only', () => {
  test('refuses a non-local base URL', async () => {
    const io = captureIo();
    expect(await run(['scan', 'https://example.com', '--local-only'], io)).toBe(2);
    expect(io.stderr.join('\n')).toMatch(/not a local address/);
  });

  test('blocks redirects to remote hosts and IPs at any hop', async () => {
    const result = await scanRoutes('/to-remote,/to-ip,/hop');
    for (const r of result.routes) expect(r.error).toMatch(/non-local address/);
  });

  test('follows local redirect chains and tolerates blocked remote subresources', async () => {
    const result = await scanRoutes('/local-hop');
    expect(result.routes[0].error).toBeUndefined();
    expect(result.routes[0].widths.length).toBeGreaterThan(0);
  });
});

describe('guard server probe', () => {
  test('reports a redirecting server as up without following the redirect', async () => {
    elsewhereHits = 0;
    expect(await probe(`${base}/elsewhere`)).toBe(true);
    expect(elsewhereHits).toBe(0);
  });
  test('reports a closed port as down', async () => {
    expect(await probe('http://127.0.0.1:9')).toBe(false);
  });
});
