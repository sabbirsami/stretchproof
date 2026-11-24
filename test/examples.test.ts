import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { readFileSync } from 'node:fs';
import { run } from '../src/cli/index.ts';
import type { ScanResult } from '../src/types.ts';
import { captureIo } from './helpers/io.ts';
import { serveDir, type StaticServer } from './helpers/server.ts';

// docs/VERIFICATION.md relies on examples/live-check: "/" is clean, "/pricing.html" has exactly one
// known error (a table wider than a phone). Keep that true, or the manual checklist gives wrong results.
describe('examples/live-check', () => {
  let server: StaticServer;
  beforeAll(async () => {
    server = await serveDir('examples/live-check');
  });
  afterAll(() => server.close());

  test('config points at the port serve.mjs uses', () => {
    const cfg = JSON.parse(readFileSync('examples/live-check/stretchproof.config.json', 'utf8'));
    expect(cfg.baseUrl).toBe('http://localhost:4173');
    expect(readFileSync('examples/live-check/serve.mjs', 'utf8')).toMatch(/\|\| 4173/);
  });

  test('home is clean and pricing has exactly the one planted error', async () => {
    const io = captureIo();
    const code = await run(['scan', server.url, '--routes', '/,/pricing.html', '--format', 'json', '--min-severity', 'info', '--no-save', '--no-screenshots'], io);
    const result = JSON.parse(io.stdout.join('\n')) as ScanResult;
    expect(code).toBe(1);
    expect(result.issues.filter((i) => i.route === '/')).toEqual([]);
    expect(result.issues.map((i) => [i.route, i.rule, i.severity, i.selector])).toEqual([['/pricing.html', 'page-overflow', 'error', 'main > table.plans']]);
  });
});
