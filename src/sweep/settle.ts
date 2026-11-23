import type { Page } from 'playwright';
import { detectorSource } from './detector-source.ts';

const NO_TRANSITIONS =
  '*,*::before,*::after{transition-duration:0s!important;transition-delay:0s!important;scroll-behavior:auto!important;caret-color:transparent!important}';

export async function injectDetector(page: Page): Promise<void> {
  const present = await page.evaluate(() => Boolean((window as unknown as { __stretchproof?: unknown }).__stretchproof)).catch(() => false);
  if (!present) await page.evaluate(detectorSource());
}

/** One-time preparation after navigation: neutralise transitions, trigger lazy content, inject the detector. */
export async function prepare(page: Page, opts: { scrollThrough?: boolean; settleMs?: number } = {}): Promise<void> {
  await page.addStyleTag({ content: NO_TRANSITIONS }).catch(() => undefined);
  await injectDetector(page);
  if (opts.scrollThrough !== false) {
    await page.evaluate(async () => {
      const step = window.innerHeight || 800;
      for (let i = 1; i <= 25; i++) {
        const y = i * step;
        if (y >= document.documentElement.scrollHeight) break;
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 30));
      }
      window.scrollTo(0, 0);
    });
  }
  await settle(page, opts.settleMs ?? 60, 'all');
}

/** Wait for a stable layout: finish or cancel animations, fonts, images, two frames. */
export async function settle(page: Page, delayMs = 60, images: 'all' | 'near' = 'near'): Promise<void> {
  await page.evaluate(async ([delay, mode]) => {
    for (const a of document.getAnimations()) {
      try {
        const end = a.effect?.getComputedTiming().endTime;
        if (end === Infinity) a.cancel();
        else a.finish();
      } catch {
        try {
          a.cancel();
        } catch {
          // ignore animations that cannot be cancelled
        }
      }
    }
    await (document.fonts?.ready ?? Promise.resolve());
    // Lazy images far below the fold never load, so per-width waits only cover nearby images.
    const near = (img: HTMLImageElement) => img.getBoundingClientRect().top < window.innerHeight * 2;
    const pending = Array.from(document.images).filter((img) => !img.complete && (mode === 'all' || near(img)));
    if (pending.length) {
      await Promise.race([
        Promise.all(pending.map((img) => img.decode().catch(() => undefined))),
        new Promise((r) => setTimeout(r, mode === 'all' ? 3000 : 400)),
      ]);
    }
    if (delay) await new Promise((r) => setTimeout(r, delay));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  }, [delayMs, images] as const);
}

/**
 * Mobile emulation keeps page zoom across viewport resizes (scale = new width / load width).
 * Reset it so every width is measured, hit-tested, and screenshotted at scale 1.
 */
export async function resetPageScale(page: Page): Promise<void> {
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setPageScaleFactor', { pageScaleFactor: 1 });
    await cdp.detach();
  } catch {
    // non-Chromium or detached page: nothing to reset
  }
}

export async function resize(page: Page, width: number, height: number, touch: boolean): Promise<void> {
  await page.setViewportSize({ width, height });
  if (touch) await resetPageScale(page);
}
