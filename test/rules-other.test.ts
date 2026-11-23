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
  return m;
}

describe('text-overlap', () => {
  test('overlapping headings are reported', async () => {
    const f = byRule((await findingsAt('text-overlap-bad', 375)).findings, 'text-overlap');
    expect(f).toHaveLength(1);
    expect(f[0].tag).toBe('h2');
    expect(f[0].related).toContain('h1.a');
  });

  test('tight leading, badges over images, and faint decorative text are not', async () => {
    expect(byRule((await findingsAt('text-overlap-ok', 375)).findings, 'text-overlap')).toEqual([]);
  });
});

describe('text-clipped', () => {
  test('fixed-height card is a warning; ellipsis and clamp are info; collapsed accordion is ignored', async () => {
    const f = byRule((await findingsAt('text-clipped', 375)).findings, 'text-clipped');
    const by = (id: string) => f.find((x) => x.selector.includes(id));
    expect(by('#card')?.severity).toBe('warn');
    expect(by('#label')?.severity).toBe('info');
    expect(by('#clamp')?.severity).toBe('info');
    expect(f).toHaveLength(3);
  });
});

describe('target-size', () => {
  test('AE8: crowded small buttons fail; inline links, lone spaced buttons, native checkboxes pass', async () => {
    const f = byRule((await findingsAt('target-size', 375)).findings, 'target-size').filter((x) => x.severity === 'warn');
    expect(f.map((x) => x.selector).sort()).toEqual(['#like', '#share']);
  });

  test('applies at desktop widths too, without touch advisories', async () => {
    const f = byRule((await findingsAt('target-size', 1280)).findings, 'target-size');
    expect(f.every((x) => x.severity === 'warn')).toBe(true);
    expect(f).toHaveLength(2);
  });
});

describe('image-distortion', () => {
  test('stretched raster is flagged; object-fit cover and SVG are not', async () => {
    const f = byRule((await findingsAt('image-distortion', 375)).findings, 'image-distortion');
    expect(f).toHaveLength(1);
    expect(f[0].selector).toContain('img.stretched');
    expect(f[0].evidence.natural).toBe('40×30');
  });
});

describe('viewport-meta', () => {
  test('AE4: a missing tag is an error and other rules measure at the real phone width', async () => {
    const m = await findingsAt('viewport-missing', 375);
    const vm = byRule(m.findings, 'viewport-meta');
    expect(vm).toHaveLength(1);
    expect(vm[0].severity).toBe('error');
    expect(m.clientWidth).toBe(375);
    expect(m.scale).toBe(1);
    expect(byRule(m.findings, 'page-overflow')).toHaveLength(1);
  });

  test('blocking zoom is a warning', async () => {
    const vm = byRule((await findingsAt('viewport-noscale', 375)).findings, 'viewport-meta');
    expect(vm).toHaveLength(1);
    expect(vm[0].severity).toBe('warn');
  });

  test('not checked at desktop widths', async () => {
    expect(byRule((await findingsAt('viewport-missing', 1280)).findings, 'viewport-meta')).toEqual([]);
  });
});

describe('fixed-coverage', () => {
  test('a cookie sheet over half the screen is flagged; a background behind the page is not', async () => {
    const f = byRule((await findingsAt('fixed-coverage', 375)).findings, 'fixed-coverage');
    expect(f).toHaveLength(1);
    expect(f[0].selector).toContain('#cookie');
  });

  test('full-screen modals, slim headers and backgrounds are not flagged', async () => {
    expect(byRule((await findingsAt('fixed-ok', 375)).findings, 'fixed-coverage')).toEqual([]);
  });
});

describe('small-text', () => {
  test('an 11px paragraph is flagged, an 11px badge is not', async () => {
    const f = byRule((await findingsAt('small-text', 375)).findings, 'small-text');
    expect(f).toHaveLength(1);
    expect(f[0].selector).toContain('#fine');
  });
});

describe('clean page', () => {
  test.each([320, 375, 768, 1280])('has no warning or error findings at %i', async (w) => {
    const f = (await findingsAt('clean', w)).findings.filter((x) => x.severity !== 'info');
    expect(f).toEqual([]);
  });
});

describe('real-world noise (from dogfooding)', () => {
  test('fixed banners over text, cropped aria-hidden wordmarks, and lists of small links', async () => {
    const f = (await findingsAt('realworld-noise', 375)).findings.filter((x) => x.severity !== 'info');
    expect(byRule(f, 'text-overlap')).toEqual([]);
    expect(byRule(f, 'text-clipped')).toEqual([]);
    const targets = byRule(f, 'target-size');
    expect(targets).toHaveLength(1);
    expect(targets[0].tag).toBe('ol');
    expect(targets[0].count).toBe(4);
  });
});
