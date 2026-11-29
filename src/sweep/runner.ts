import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, BrowserContext, Page } from 'playwright';
import { launchChromium } from './launch.ts';
import { aggregate, sortIssues, summarize, type WidthFindings } from '../aggregate/merge.ts';
import { flipWidths } from '../shared/media.ts';
// Plain ESM shared with the plugin guard, so both apply the same rule.
import { isLocalUrl, LOCAL_ONLY_PROXY } from '../../plugin/scripts/local-url.mjs';
import type { BreakpointScan, Measurement, MeasureOptions, RuleId } from '../shared/types.ts';
import type { Issue, RouteResult, ScanResult } from '../types.ts';
import { prepare, resize, settle } from './settle.ts';
import { heightFor, planWidths, type Preset, splitByTouch } from './widths.ts';

declare const __SP_VERSION__: string;
const VERSION = typeof __SP_VERSION__ === 'string' ? __SP_VERSION__ : '0.0.0-dev';

export interface ScanOptions {
  baseUrl: string;
  routes: string[];
  preset: Preset;
  minWidth: number;
  maxWidth: number;
  touchThreshold: number;
  settleMs: number;
  reload: boolean;
  concurrency: number;
  timeoutMs: number;
  rules?: RuleId[];
  ignore?: string[];
  /** Measure exactly these widths instead of a preset plan. */
  widths?: number[];
  storageState?: string;
  /** Route every non-local request (any redirect hop, subresources) to a dead proxy. Used by the guard. */
  localOnly?: boolean;
  screenshots?: { dir: string; max: number };
  /** Called after each route finishes, for progress output. */
  onRoute?: (route: RouteResult, issues: Issue[]) => void;
  browser?: Browser;
}

export const DEFAULT_SCAN: Omit<ScanOptions, 'baseUrl' | 'routes'> = {
  preset: 'standard',
  minWidth: 320,
  maxWidth: 1920,
  touchThreshold: 1024,
  settleMs: 60,
  reload: false,
  concurrency: 3,
  timeoutMs: 30_000,
};

export function routeError(err: Error, opts: ScanOptions): string {
  const first = err.message.split('\n')[0];
  if (/ERR_ACCESS_DENIED/.test(first)) return `${first} (something, usually a coding agent's sandbox, blocked the browser's connection; run the command outside the sandbox or allow network access)`;
  if (opts.localOnly && /ERR_PROXY_CONNECTION_FAILED/.test(first)) return `blocked: the page sent the browser to a non-local address (local-only mode). ${first}`;
  return first;
}

type Method = 'breakpoints' | 'measure' | 'ensureDeviceViewport';

/** Call a method of the injected detector (window.__stretchproof) by name. */
export function callDetector<T>(page: Page, method: Method, arg?: unknown): Promise<T> {
  return page.evaluate(
    ([m, a]) => (window as unknown as { __stretchproof: Record<string, (x: unknown) => unknown> }).__stretchproof[m](a),
    [method, arg] as const,
  ) as Promise<T>;
}

/** Media-query flip widths from stylesheet text that the page could not read (cross-origin). */
async function crossOriginFlips(context: BrowserContext, urls: string[], localOnly = false): Promise<number[]> {
  const flips: number[] = [];
  for (const url of urls.slice(0, 20)) {
    if (localOnly && !isLocalUrl(url)) continue;
    try {
      const res = await context.request.get(url, { timeout: 10_000 });
      if (!res.ok()) continue;
      const css = await res.text();
      for (const m of css.matchAll(/@media([^{]+)\{/g)) flips.push(...flipWidths(m[1]));
    } catch {
      // unreachable stylesheet: skip
    }
  }
  return flips;
}

async function newContext(browser: Browser, opts: ScanOptions, width: number, touch: boolean) {
  return browser.newContext({
    viewport: { width, height: heightFor(width) },
    isMobile: touch,
    hasTouch: touch,
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
    locale: 'en-US',
    timezoneId: 'UTC',
    bypassCSP: true,
    ...(opts.storageState ? { storageState: opts.storageState } : {}),
    ...(opts.localOnly ? { proxy: LOCAL_ONLY_PROXY } : {}),
  });
}

async function openPage(context: BrowserContext, url: string, opts: ScanOptions, touch: boolean): Promise<Page> {
  const page = await context.newPage();
  page.setDefaultTimeout(opts.timeoutMs);
  const res = await page.goto(url, { waitUntil: 'load', timeout: opts.timeoutMs });
  if (res && res.status() >= 400) throw new Error(`HTTP ${res.status()} for ${url}`);
  await prepare(page, { settleMs: opts.settleMs });
  if (touch) {
    await callDetector(page, 'ensureDeviceViewport');
    await settle(page, opts.settleMs);
  }
  return page;
}

async function measureWidths(
  page: Page,
  widths: number[],
  touch: boolean,
  opts: ScanOptions,
  url: string,
  out: WidthFindings[],
  unreliable: number[],
): Promise<void> {
  for (const width of widths) {
    if (opts.reload) {
      await resize(page, width, heightFor(width), touch);
      await page.goto(url, { waitUntil: 'load', timeout: opts.timeoutMs });
      await prepare(page, { settleMs: opts.settleMs });
      if (touch) await callDetector(page, 'ensureDeviceViewport');
    } else {
      await resize(page, width, heightFor(width), touch);
    }
    await settle(page, opts.settleMs);
    const m = await callDetector<Measurement>(page, 'measure', {
      touch,
      ...(opts.rules ? { rules: opts.rules } : {}),
      ...(opts.ignore?.length ? { ignore: opts.ignore } : {}),
    } satisfies MeasureOptions);
    if (m.scale !== 1 || m.clientWidth !== width) unreliable.push(width);
    out.push({ width, findings: m.findings });
  }
}

async function screenshot(page: Page, touch: boolean, issue: Issue, dir: string, file: string): Promise<boolean> {
  try {
    await resize(page, issue.worstWidth, heightFor(issue.worstWidth), touch);
    await settle(page, 0);
    const box = await page.evaluate((path) => {
      const el = document.querySelector(path) as HTMLElement | null;
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'nearest' });
      el.setAttribute('data-stretchproof-outline', '');
      const style = document.createElement('style');
      style.id = '__sp_outline';
      style.textContent =
        '[data-stretchproof-outline]{outline:3px solid #e5484d!important;outline-offset:-3px!important}' +
        '#__sp_edge{position:absolute;top:0;width:0;border-left:2px dashed #e5484d;z-index:2147483647;pointer-events:none}' +
        '#__sp_edge span{position:absolute;top:4px;right:4px;white-space:nowrap;font:600 11px/1.4 system-ui,sans-serif;background:#e5484d;color:#fff;padding:1px 5px;border-radius:3px}';
      document.head.appendChild(style);
      // Mark where the screen ends so overflow past it is obvious in the image.
      const edge = document.createElement('div');
      edge.id = '__sp_edge';
      edge.style.left = `${document.documentElement.clientWidth}px`;
      edge.style.height = `${document.documentElement.scrollHeight}px`;
      edge.innerHTML = `<span>${document.documentElement.clientWidth}px screen edge</span>`;
      document.body.appendChild(edge);
      const r = el.getBoundingClientRect();
      return { x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height, docW: document.documentElement.scrollWidth, docH: document.documentElement.scrollHeight };
    }, issue.domPath);
    if (!box) return false;
    const pad = 48;
    const vw = issue.worstWidth;
    const x = Math.max(0, Math.min(box.x - pad, box.docW - vw));
    const width = Math.min(Math.max(vw, box.w + pad * 2), box.docW - x);
    const y = Math.max(0, box.y - pad);
    const height = Math.min(Math.max(box.h + pad * 2, 240), 1400, box.docH - y);
    await page.screenshot({ path: join(dir, file), type: 'jpeg', quality: 70, fullPage: true, clip: { x, y, width, height } });
    return true;
  } catch {
    return false;
  } finally {
    await page
      .evaluate(() => {
        document.getElementById('__sp_outline')?.remove();
        document.getElementById('__sp_edge')?.remove();
        document.querySelectorAll('[data-stretchproof-outline]').forEach((el) => el.removeAttribute('data-stretchproof-outline'));
      })
      .catch(() => undefined);
  }
}

interface RouteOutcome {
  result: RouteResult;
  issues: Issue[];
}

async function scanRoute(browser: Browser, route: string, opts: ScanOptions, shots: { left: number }): Promise<RouteOutcome> {
  const started = Date.now();
  const url = new URL(route, opts.baseUrl).href;
  const contexts: BrowserContext[] = [];
  const perWidth: WidthFindings[] = [];
  const unreliable: number[] = [];
  let widths: number[] = [];
  let flips: number[] = [];
  try {
    // Desktop context first: collect breakpoints at a wide layout.
    const desktopCtx = await newContext(browser, opts, Math.max(opts.touchThreshold, 1280), false);
    contexts.push(desktopCtx);
    const desktop = await openPage(desktopCtx, url, opts, false);
    const bp = await callDetector<BreakpointScan>(desktop, 'breakpoints');
    flips = [...new Set([...bp.flips, ...(await crossOriginFlips(desktopCtx, bp.crossOrigin, opts.localOnly))])].sort((a, b) => a - b);
    widths = opts.widths?.length
      ? [...new Set(opts.widths)].sort((a, b) => a - b)
      : planWidths({ preset: opts.preset, min: opts.minWidth, max: opts.maxWidth, flips: [...flips, opts.touchThreshold] });
    const split = splitByTouch(widths, opts.touchThreshold);

    let touchPage: Page | null = null;
    if (split.touch.length) {
      const touchCtx = await newContext(browser, opts, split.touch[0], true);
      contexts.push(touchCtx);
      touchPage = await openPage(touchCtx, url, opts, true);
      await measureWidths(touchPage, split.touch, true, opts, url, perWidth, unreliable);
    }
    await measureWidths(desktop, split.desktop, false, opts, url, perWidth, unreliable);

    const issues = aggregate(route, widths, perWidth);

    if (opts.screenshots && shots.left > 0) {
      await mkdir(opts.screenshots.dir, { recursive: true });
      for (const issue of issues) {
        if (shots.left <= 0 || issue.severity === 'info' || issue.rule === 'viewport-meta') continue;
        const touch = issue.worstWidth < opts.touchThreshold;
        const page = touch ? touchPage : desktop;
        if (!page) continue;
        const file = `${issue.fingerprint}.jpg`;
        shots.left--;
        if (await screenshot(page, touch, issue, opts.screenshots.dir, file)) issue.screenshot = file;
      }
    }
    return {
      result: { route, url, widths, flips, durationMs: Date.now() - started, ...(unreliable.length ? { unreliableWidths: unreliable } : {}) },
      issues,
    };
  } catch (err) {
    return {
      result: { route, url, widths, flips, durationMs: Date.now() - started, error: routeError(err as Error, opts) },
      issues: [],
    };
  } finally {
    await Promise.all(contexts.map((c) => c.close().catch(() => undefined)));
  }
}

export async function scan(input: Partial<ScanOptions> & Pick<ScanOptions, 'baseUrl' | 'routes'>): Promise<ScanResult> {
  const opts: ScanOptions = { ...DEFAULT_SCAN, ...input };
  const startedAt = new Date();
  const browser = opts.browser ?? (await launchChromium());
  const shots = { left: opts.screenshots?.max ?? 0 };
  const outcomes: RouteOutcome[] = new Array(opts.routes.length);
  let next = 0;
  try {
    const worker = async () => {
      while (next < opts.routes.length) {
        const i = next++;
        outcomes[i] = await scanRoute(browser, opts.routes[i], opts, shots);
        opts.onRoute?.(outcomes[i].result, outcomes[i].issues);
      }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(opts.concurrency, opts.routes.length)) }, worker));
  } finally {
    if (!opts.browser) await browser.close();
  }
  const routes = outcomes.map((o) => o.result);
  const issues = sortIssues(outcomes.flatMap((o) => o.issues));
  const widthCount = new Set(routes.flatMap((r) => r.widths)).size;
  return {
    schemaVersion: 1,
    tool: { name: 'stretchproof', version: VERSION },
    baseUrl: opts.baseUrl,
    preset: opts.preset,
    range: [opts.minWidth, opts.maxWidth],
    touchThreshold: opts.touchThreshold,
    startedAt: startedAt.toISOString(),
    durationMs: Date.now() - startedAt.getTime(),
    routes,
    issues,
    summary: summarize(issues, routes.length, widthCount),
  };
}
