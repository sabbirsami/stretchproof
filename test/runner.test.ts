import { afterAll, beforeAll, expect, test } from 'vitest';
import { chromium, type Browser } from 'playwright';
import { scan } from '../src/sweep/runner.ts';
import type { ScanResult } from '../src/types.ts';
import { FIXTURES, serveDir, type StaticServer } from './helpers/server.ts';

let server: StaticServer;
let browser: Browser;
beforeAll(async () => {
  server = await serveDir(FIXTURES);
  browser = await chromium.launch();
});
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

const run = (routes: string[], extra: Parameters<typeof scan>[0] extends infer T ? Partial<T> : never = {}) =>
  scan({ baseUrl: server.url, routes, browser, settleMs: 0, ...extra });

test('a bug between two breakpoints is caught exactly within them', async () => {
  const r = await run(['/runner-breakpoint']);
  const issue = r.issues.find((i) => i.rule === 'page-overflow');
  expect(issue?.ranges).toEqual([[640, 767]]);
  expect(r.routes[0].widths).toEqual(expect.arrayContaining([639, 640, 767, 768, 1023, 1024]));
});

test('missing viewport meta: one error over touch widths, other rules measured at real width', async () => {
  const r = await run(['/viewport-missing']);
  const vm = r.issues.filter((i) => i.rule === 'viewport-meta');
  expect(vm).toHaveLength(1);
  expect(vm[0].widths.every((w) => w < 1024)).toBe(true);
  const overflow = r.issues.find((i) => i.rule === 'page-overflow');
  expect(overflow?.ranges[0][0]).toBe(320);
  expect(overflow?.ranges.at(-1)?.[1]).toBeLessThan(600);
  expect(r.routes[0].unreliableWidths).toBeUndefined();
});

test('infinite animations do not crash and fade-in content ends visible', async () => {
  const r = await run(['/runner-anim'], { preset: 'quick' });
  expect(r.routes[0].error).toBeUndefined();
  expect(r.issues.some((i) => i.rule === 'small-text' && i.selector.includes('#fine'))).toBe(true);
});

test('an unreachable route is a route error and the scan continues', async () => {
  const r = await run(['/does-not-exist', '/clean'], { preset: 'quick' });
  expect(r.routes[0].error).toMatch(/404/);
  expect(r.routes[1].error).toBeUndefined();
});

test('three consecutive scans are identical apart from timing', async () => {
  const strip = (r: ScanResult) => JSON.stringify({ ...r, startedAt: 0, durationMs: 0, routes: r.routes.map((x) => ({ ...x, durationMs: 0 })) });
  const routes = ['/overflow-heading', '/text-clipped', '/target-size'];
  const a = strip(await run(routes));
  const b = strip(await run(routes));
  const c = strip(await run(routes));
  expect(b).toBe(a);
  expect(c).toBe(a);
});
