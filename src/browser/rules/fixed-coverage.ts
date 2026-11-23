import type { RawFinding } from '../../shared/types.ts';
import type { Ctx } from '../context.ts';

/** Fixed layers (banners, sheets) that cover a large share of a small screen. */
export function fixedCoverage(ctx: Ctx): RawFinding[] {
  const findings: RawFinding[] = [];
  for (const el of ctx.elements) {
    if (ctx.style(el).position !== 'fixed') continue;
    if (el.parentElement && !ctx.isRoot(el.parentElement) && ctx.fixedAncestor(el.parentElement)) continue;
    if (!ctx.isVisible(el)) continue;
    const st = ctx.style(el);
    // Decorative layers: painted behind the page, click-through, or without any content.
    if (Number.parseInt(st.zIndex, 10) < 0 || st.pointerEvents === 'none') continue;
    if (!(el.textContent ?? '').trim() && !el.querySelector('img,video,button,a,input,iframe')) continue;
    const r = ctx.rect(el);
    const left = Math.max(r.left, 0);
    const right = Math.min(r.right, ctx.vw);
    const top = Math.max(r.top, 0);
    const bottom = Math.min(r.bottom, ctx.vh);
    if (right <= left || bottom <= top) continue;
    const share = (bottom - top) / ctx.vh;
    if (share < 0.35 || share > 0.9 || right - left < ctx.vw * 0.5) continue;
    // Skip layers painted behind the page (e.g. fixed backgrounds with a negative z-index).
    const points: Array<[number, number]> = [
      [(left + right) / 2, (top + bottom) / 2],
      [left + (right - left) * 0.25, top + (bottom - top) * 0.25],
      [left + (right - left) * 0.75, top + (bottom - top) * 0.75],
    ];
    const onTop = points.some(([x, y]) => {
      const hit = document.elementFromPoint(x, y);
      return Boolean(hit && (hit === el || el.contains(hit)));
    });
    if (!onTop) continue;
    const pct = Math.round(share * 100);
    findings.push(
      ctx.finding(el, {
        rule: 'fixed-coverage',
        severity: 'warn',
        message: `fixed <${el.tagName.toLowerCase()}> covers ${pct}% of the ${ctx.vw}×${ctx.vh} screen`,
        metric: pct,
        evidence: { coveragePct: pct, viewportWidth: ctx.vw, viewportHeight: ctx.vh },
        hints: ['shrink it on small screens, make it dismissible, or let it scroll with the page'],
      }),
    );
  }
  return findings;
}
