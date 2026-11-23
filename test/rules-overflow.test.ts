import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { Browser } from 'playwright';
import { FIXTURES, serveDir, type StaticServer } from './helpers/server.ts';
import { byRule, launch, load } from './helpers/page.ts';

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

async function findingsAt(name: string, width: number) {
  const loaded = await load(browser, `${server.url}/${name}`, width);
  const m = await loaded.measureAt(width);
  await loaded.context.close();
  return m.findings;
}

describe('page-overflow', () => {
  test('AE1: a wide heading is the single culprit with its overflow distance', async () => {
    const f = byRule(await findingsAt('overflow-heading', 360), 'page-overflow');
    expect(f).toHaveLength(1);
    expect(f[0].tag).toBe('h1');
    expect(f[0].selector).toContain('h1.hero-title');
    expect(f[0].evidence.overflowPx).toBe(37);
    expect(f[0].severity).toBe('error');
  });

  test('the wide heading fits at 420', async () => {
    expect(await findingsAt('overflow-heading', 420)).toEqual([]);
  });

  test('AE2: slides inside a horizontal scroll container are ignored', async () => {
    expect(await findingsAt('overflow-carousel', 375)).toEqual([]);
  });

  test('grid children overflowing together are reported once on the grid', async () => {
    const f = byRule(await findingsAt('overflow-grid', 375), 'page-overflow');
    expect(f).toHaveLength(1);
    expect(f[0].selector).toContain('div.cards');
    expect(f[0].count).toBe(3);
    expect(f[0].hints.join(' ')).toMatch(/grid-template-columns/);
  });

  test('a non-fixed element fully past the right edge still scrolls the page', async () => {
    const f = byRule(await findingsAt('overflow-offpage', 375), 'page-overflow');
    expect(f).toHaveLength(1);
    expect(f[0].selector).toContain('div.panel');
  });

  test('a long unbreakable word is caught through its text and hinted', async () => {
    const f = byRule(await findingsAt('overflow-longword', 375), 'page-overflow');
    expect(f).toHaveLength(1);
    expect(f[0].tag).toBe('p');
    expect(f[0].hints.join(' ')).toMatch(/long unbreakable word/);
  });
});

describe('content-cut-off', () => {
  test('AE3: root overflow-x hidden does not hide a cut-off banner', async () => {
    const all = await findingsAt('overflow-masked', 375);
    expect(byRule(all, 'page-overflow')).toEqual([]);
    const f = byRule(all, 'content-cut-off');
    expect(f).toHaveLength(1);
    expect(f[0].evidence.overflowPx).toBe(50);
  });
});

describe('offscreen-left', () => {
  test('content shifted left of the viewport is unreachable', async () => {
    const f = byRule(await findingsAt('overflow-left', 375), 'offscreen-left');
    expect(f).toHaveLength(1);
    expect(f[0].evidence.offscreenPx).toBe(60);
  });
});

describe('ignored patterns', () => {
  test('closed fixed drawers and left:-9999px skip links are ignored', async () => {
    expect(await findingsAt('overflow-offcanvas', 375)).toEqual([]);
  });

  test.each([320, 375, 768, 1280])('clean page has no overflow findings at %i', async (w) => {
    const f = await findingsAt('clean', w);
    expect(f.filter((x) => ['page-overflow', 'content-cut-off', 'offscreen-left'].includes(x.rule))).toEqual([]);
  });
});

describe('trial-run regressions', () => {
  test('a scroll-container pre is never blamed; the table gets a nowrap hint, not a fake long word', async () => {
    const f = byRule(await findingsAt('overflow-table-pre', 375), 'page-overflow');
    expect(f.map((x) => x.tag)).toEqual(['table']);
    expect(f[0].hints).toContain('table cells use white-space: nowrap');
    expect(f[0].hints.join(' ')).not.toMatch(/long unbreakable word/);
    expect(f[0].text).toMatch(/^Product Origin Grade/);
  });
});
