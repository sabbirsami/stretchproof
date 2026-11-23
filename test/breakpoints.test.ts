import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from 'playwright';
import type { BreakpointScan } from '../src/shared/types.ts';
import { FIXTURES, serveDir, type StaticServer } from './helpers/server.ts';
import { launch, load } from './helpers/page.ts';

let server: StaticServer;
let browser: Browser;
beforeAll(async () => {
  server = await serveDir(FIXTURES);
  browser = await launch();
});
afterAll(async () => {
  await browser?.close();
  await server?.close();
});

test('finds media queries nested in rules and layers, skipping container and height queries', async () => {
  const { page, context } = await load(browser, `${server.url}/breakpoints-tw4`, 1280);
  const scan = await page.evaluate(
    () => (window as unknown as { __stretchproof: { breakpoints(): BreakpointScan } }).__stretchproof.breakpoints(),
  );
  expect(scan.flips).toEqual([501, 640, 768, 1024, 1280, 1536, 5000]);
  expect(scan.crossOrigin).toEqual([]);
  await context.close();
});
