import type { RawFinding, ViewportMetaStatus } from '../../shared/types.ts';
import type { Ctx } from '../context.ts';

const KEY = '__stretchproofViewport';

export function readViewportMeta(): ViewportMetaStatus {
  const meta = document.querySelector('meta[name="viewport" i]');
  const content = meta?.getAttribute('content') ?? '';
  const c = content.toLowerCase().replace(/\s+/g, '');
  const fixed = /(?:^|,)width=(\d+)/.exec(c);
  const maxScale = /maximum-scale=([\d.]+)/.exec(c);
  return {
    present: Boolean(meta),
    content,
    deviceWidth: /(?:^|,)width=device-width/.test(c),
    fixedWidth: fixed ? Number(fixed[1]) : null,
    blocksZoom: /user-scalable=(no|0)(?:,|$)/.test(c) || (maxScale ? Number(maxScale[1]) < 2 : false),
  };
}

/**
 * Record the page's original viewport meta, then make the page lay out at device width so
 * every other rule measures what a phone would show once the tag is fixed.
 */
export function ensureDeviceViewport(): ViewportMetaStatus {
  const w = window as unknown as Record<string, ViewportMetaStatus>;
  if (!w[KEY]) w[KEY] = readViewportMeta();
  const status = w[KEY];
  if (!status.deviceWidth) {
    let meta = document.querySelector('meta[name="viewport" i]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'viewport');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', 'width=device-width, initial-scale=1');
  }
  return status;
}

export function viewportMeta(ctx: Ctx): RawFinding[] {
  const status = (window as unknown as Record<string, ViewportMetaStatus>)[KEY] ?? readViewportMeta();
  const meta = status.present ? document.querySelector('meta[name="viewport" i]') : null;
  const target = meta ?? document.head ?? document.documentElement;
  const evidence = { content: status.content || '(none)', viewportWidth: ctx.vw };
  if (!status.present || !status.deviceWidth) {
    return [
      ctx.finding(target, {
        rule: 'viewport-meta',
        severity: 'error',
        message: !status.present
          ? 'missing <meta name="viewport">: phones render the page at 980px and shrink it'
          : `viewport meta does not use width=device-width (${status.content})`,
        metric: 1,
        evidence,
        hints: ['add <meta name="viewport" content="width=device-width, initial-scale=1">'],
      }),
    ];
  }
  if (status.blocksZoom) {
    return [
      ctx.finding(target, {
        rule: 'viewport-meta',
        severity: 'warn',
        message: `viewport meta blocks pinch zoom (${status.content}); WCAG 1.4.4 requires zoom to 200%`,
        metric: 1,
        evidence,
        hints: ['remove user-scalable=no and maximum-scale below 2'],
      }),
    ];
  }
  return [];
}
