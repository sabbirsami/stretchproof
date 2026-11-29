import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser, BrowserContext, CDPSession, Page } from 'playwright';
import { launchChromium } from './launch.ts';
import { aggregate, sortIssues, summarize, type WidthFindings } from '../aggregate/merge.ts';
import { flipWidths } from '../shared/media.ts';
// Plain ESM shared with the plugin guard, so both apply the same rule.
import { isLocalUrl, LOCAL_ONLY_PROXY } from '../../plugin/scripts/local-url.mjs';
import type { BreakpointScan, Measurement, MeasureOptions, RuleId } from '../shared/types.ts';
import type { Issue, RouteResult, ScanResult } from '../types.ts';
import { prepare, resize, settle } from './settle.ts';
import { INTER_TIGHT } from '../shared/fonts.ts';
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

/** Annotation colours per severity, matching the HTML report. */
const SHOT_COLOR: Record<Issue['severity'], string> = { error: '209,41,27', warn: '196,98,10', info: '14,116,144' };

/**
 * Annotated screenshot of one issue at its worst width: the element boxed and labelled, the screen
 * edge drawn, anything past it hatched, cropped around the element and captured at 2x for sharpness.
 * The overlays are removed afterwards; the page is not measured again after screenshots.
 */
async function screenshot(page: Page, touch: boolean, issue: Issue, dir: string, file: string): Promise<boolean> {
  const vw = issue.worstWidth;
  const vh = heightFor(vw);
  let cdp: CDPSession | null = null;
  try {
    await resize(page, vw, vh, touch);
    cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: vw, height: vh, deviceScaleFactor: 2, mobile: touch });
    await settle(page, 0);
    const label = [issue.tag, ...issue.classes.slice(0, 1)].filter(Boolean).join('.');
    const clip = await page.evaluate(
      async ({ path, rgb, font, label }) => {
        const el = document.querySelector(path) as HTMLElement | null;
        if (!el) return null;
        el.scrollIntoView({ block: 'center', inline: 'nearest' });
        const root = document.documentElement;
        const cw = root.clientWidth;
        const docW = root.scrollWidth;
        const docH = root.scrollHeight;
        const b = el.getBoundingClientRect();
        const r = { left: b.left + scrollX, top: b.top + scrollY, width: b.width, height: b.height };
        // Crop: the element centred with room around it, wide enough to show what spills past the edge.
        const pad = 56;
        const x = Math.max(0, Math.min(r.left - pad, docW - cw));
        const width = Math.min(Math.max(cw, r.width + pad * 2), docW - x);
        const height = Math.min(Math.max(r.height + 2 * 72, Math.round(width * 0.62), 260), 1400, docH);
        let y = Math.max(0, Math.min(r.top + r.height / 2 - height / 2, docH - height));
        if (r.height < height - 80 && r.top - 36 < y) y = Math.max(0, r.top - 44);
        const c = (a: number) => `rgba(${rgb},${a})`;
        // Reports show a shot about 620px wide, so size the annotations to read the same in every crop.
        const s = Math.min(1.8, Math.max(0.55, width / 620));
        const px = (n: number) => `${(n * s).toFixed(1)}px`;
        const line = Math.max(1.5, 2 * s);
        const style = document.createElement('style');
        style.id = '__sp_style';
        style.textContent =
          `@font-face{font-family:__sp_font;font-weight:600;src:url(data:font/woff2;base64,${font}) format("woff2")}` +
          '.__sp{position:absolute;z-index:2147483647;pointer-events:none;box-sizing:border-box;margin:0}' +
          `.__sp_pill{font:600 ${px(11)}/${px(22)} __sp_font,system-ui,sans-serif;height:${px(22)};padding:0 ${px(9)};white-space:nowrap;letter-spacing:0}` +
          `.__sp_edge{background:#0b130b;color:#dbff83;border-radius:999px;transform-origin:0 0}`;
        document.head.appendChild(style);
        const add = (css: string, text = '', cls = '') => {
          const d = document.createElement('div');
          d.className = `__sp ${cls}`;
          d.style.cssText = css;
          d.textContent = text;
          root.appendChild(d);
          return d;
        };
        // Everything past the screen edge is off screen: hatch it.
        if (docW > cw)
          add(`left:${cw}px;top:${y}px;width:${docW - cw}px;height:${height}px;background:repeating-linear-gradient(135deg,${c(0.2)} 0 2px,transparent 2px 9px),${c(0.06)}`);
        const o = line + 1;
        add(`left:${r.left - o}px;top:${r.top - o}px;width:${r.width + 2 * o}px;height:${r.height + 2 * o}px;border:${line}px solid ${c(1)};background:${c(0.08)};box-shadow:0 0 0 1px rgba(255,255,255,.9)`);
        const tagH = 22 * s;
        const tagTop = r.top - o - tagH >= y ? r.top - o - tagH : r.top + r.height + o;
        add(`left:${Math.max(x, r.left - o)}px;top:${tagTop}px;background:${c(1)};color:#fff`, label, '__sp_pill');
        // Edge labels run down the edge line, inside the off-screen area when it is wide enough.
        const gap = 6 * s;
        if (docW > cw || r.left + r.width > cw) {
          add(`left:${cw - line / 2}px;top:${y}px;width:${line}px;height:${height}px;background:#0b130b;box-shadow:0 0 0 1px rgba(255,255,255,.85)`);
          const inside = docW - cw >= tagH + gap * 2;
          const left = inside ? cw + line / 2 + gap + tagH : cw - line / 2 - gap;
          add(`left:${left}px;top:${y + 12 * s}px;transform:rotate(90deg)`, `${cw}px screen edge`, '__sp_pill __sp_edge');
        }
        if (r.left < 0)
          add(`left:${x + gap + tagH}px;top:${y + 12 * s}px;transform:rotate(90deg)`, `${Math.round(-r.left)}px off screen to the left`, '__sp_pill __sp_edge');
        await document.fonts.load('600 11px __sp_font').catch(() => undefined);
        return { x, y, width, height };
      },
      { path: issue.domPath, rgb: SHOT_COLOR[issue.severity], font: INTER_TIGHT[600], label },
    );
    if (!clip) return false;
    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 82, captureBeyondViewport: true, clip: { ...clip, scale: 1 } });
    await writeFile(join(dir, file), Buffer.from(shot.data, 'base64'));
    return true;
  } catch {
    return false;
  } finally {
    await page
      .evaluate(() => {
        document.getElementById('__sp_style')?.remove();
        document.querySelectorAll('.__sp').forEach((el) => el.remove());
      })
      .catch(() => undefined);
    if (cdp) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: vw, height: vh, deviceScaleFactor: 1, mobile: touch }).catch(() => undefined);
      await cdp.detach().catch(() => undefined);
    }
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
