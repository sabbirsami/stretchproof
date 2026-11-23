// Plain ESM shared with the plugin guard, so both apply the same rule.
import { LOCAL_ONLY_PROXY } from '../../plugin/scripts/local-url.mjs';
import type { Browser } from 'playwright';

const ASSET = /\.(png|jpe?g|gif|webp|avif|svg|ico|pdf|zip|mp4|webm|mp3|css|js|json|xml|txt|woff2?)$/i;

export function normalizeLink(href: string, base: URL): string | null {
  if (/^(mailto|tel|javascript|data):/i.test(href)) return null;
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  if (url.origin !== base.origin || ASSET.test(url.pathname)) return null;
  if (url.pathname.split('/').some((seg) => seg.startsWith('.'))) return null; // .git, .env, dotfiles
  const path = url.pathname.replace(/\/+$/, '') || '/';
  return path;
}

/** Same-origin breadth-first crawl collecting route paths from rendered links. */
export async function crawl(browser: Browser, baseUrl: string, max = 10, timeoutMs = 20_000, localOnly = false): Promise<string[]> {
  const base = new URL(baseUrl);
  const start = base.pathname.replace(/\/+$/, '') || '/';
  const found: string[] = [start];
  const queue: string[] = [start];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...(localOnly ? { proxy: LOCAL_ONLY_PROXY } : {}) });
  try {
    while (queue.length && found.length < max) {
      const path = queue.shift()!;
      const page = await context.newPage();
      try {
        await page.goto(new URL(path, base).href, { waitUntil: 'load', timeout: timeoutMs });
        const hrefs = await page.$$eval('a[href]', (as) => as.map((a) => a.getAttribute('href') ?? ''));
        for (const href of hrefs) {
          const p = normalizeLink(href, base);
          if (p && !found.includes(p) && found.length < max) {
            found.push(p);
            queue.push(p);
          }
        }
      } catch {
        // unreachable page: keep crawling others
      } finally {
        await page.close();
      }
    }
  } finally {
    await context.close();
  }
  return found;
}

export function mergeRoutes(lists: string[][], max: number): string[] {
  const out: string[] = [];
  for (const list of lists) for (const r of list) if (!out.includes(r) && out.length < max) out.push(r);
  return out;
}
