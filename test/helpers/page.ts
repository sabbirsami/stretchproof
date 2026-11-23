import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import type { Measurement, MeasureOptions, RawFinding } from '../../src/shared/types.ts';
import { heightFor } from '../../src/sweep/widths.ts';
import { prepare, settle } from '../../src/sweep/settle.ts';

export const launch = (): Promise<Browser> => chromium.launch();

export interface Loaded {
  page: Page;
  context: BrowserContext;
  measureAt(width: number, opts?: Partial<MeasureOptions>): Promise<Measurement>;
}

/** Open a page in a touch (< 1024) or desktop context and prepare it like the runner does. */
export async function load(browser: Browser, url: string, width: number): Promise<Loaded> {
  const touch = width < 1024;
  const context = await browser.newContext({
    viewport: { width, height: heightFor(width) },
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    bypassCSP: true,
  });
  const page = await context.newPage();
  await page.goto(url);
  await prepare(page);
  if (touch) {
    await page.evaluate(() => (window as unknown as { __stretchproof: { ensureDeviceViewport(): unknown } }).__stretchproof.ensureDeviceViewport());
    await settle(page, 0);
  }
  return {
    page,
    context,
    async measureAt(w: number, opts: Partial<MeasureOptions> = {}) {
      await page.setViewportSize({ width: w, height: heightFor(w) });
      await settle(page, 0);
      return page.evaluate(
        (o) => (window as unknown as { __stretchproof: { measure(o: MeasureOptions): Measurement } }).__stretchproof.measure(o),
        { touch, ...opts } as MeasureOptions,
      );
    },
  };
}

export const byRule = (findings: RawFinding[], rule: string) => findings.filter((f) => f.rule === rule);
