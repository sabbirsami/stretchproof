import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { crawl, normalizeLink } from '../src/routes/crawl.ts';
import { fileRoutes, fileToRoute } from '../src/routes/file-routes.ts';
import { FIXTURES, serveDir, type StaticServer } from './helpers/server.ts';

describe('fileToRoute', () => {
  test.each([
    ['app/page.tsx', '/'],
    ['app/(marketing)/about/page.tsx', '/about'],
    ['src/app/shop/cart/page.jsx', '/shop/cart'],
    ['app/blog/[slug]/page.tsx', null],
    ['app/@modal/login/page.tsx', null],
    ['app/_private/page.tsx', null],
    ['pages/index.tsx', '/'],
    ['pages/contact.tsx', '/contact'],
    ['pages/_app.tsx', null],
    ['pages/api/hello.ts', null],
    ['src/pages/blog/index.astro', '/blog'],
    ['src/routes/(app)/settings/+page.svelte', '/settings'],
    ['src/routes/+page.svelte', '/'],
    ['components/Header.tsx', null],
    ['app/layout.tsx', null],
  ])('%s → %s', (file, route) => {
    expect(fileToRoute(file)).toBe(route);
  });

  test('lists static routes of a project', () => {
    expect(fileRoutes(join(FIXTURES, 'project-next'))).toEqual(['/', '/about']);
  });
});

describe('crawl', () => {
  let server: StaticServer;
  let browser: Browser;
  beforeAll(async () => {
    server = await serveDir(join(FIXTURES, 'site'));
    browser = await chromium.launch();
  });
  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  test('normalizes links and drops assets, hashes and other origins', () => {
    const base = new URL('http://h/');
    expect(normalizeLink('/about/#team', base)).toBe('/about');
    expect(normalizeLink('mailto:x@y.z', base)).toBeNull();
    expect(normalizeLink('/logo.png', base)).toBeNull();
    expect(normalizeLink('https://other.com/', base)).toBeNull();
    expect(normalizeLink('/.git/', base)).toBeNull();
    expect(normalizeLink('/.stretchproof/last', base)).toBeNull();
  });

  test('stays same-origin and respects the cap', async () => {
    const routes = await crawl(browser, server.url, 3);
    expect(routes).toHaveLength(3);
    expect(routes[0]).toBe('/');
    expect(routes.every((r) => r.startsWith('/'))).toBe(true);
  });
});
