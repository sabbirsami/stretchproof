import { afterAll, beforeAll, expect, test } from 'vitest';
import type { Browser } from 'playwright';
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

test('detector loads into a fixture page and reports its version', async () => {
  const { page, context } = await load(browser, `${server.url}/clean`, 375);
  const version = await page.evaluate(() => (window as unknown as { __stretchproof: { version: string } }).__stretchproof.version);
  expect(version).toMatch(/^\d+\.\d+\.\d+/);
  await context.close();
});
