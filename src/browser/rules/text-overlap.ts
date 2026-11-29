import type { RawFinding } from '../../shared/types.ts';
import { type Ctx, hasOwnText, ownTextRects } from '../context.ts';
import { readableSelector } from '../selector.ts';

interface Item {
  el: Element;
  rects: Array<{ left: number; right: number; top: number; bottom: number; height: number }>;
}

const ROW = 64;
/** Text rects include empty ascender/descender space; compare only the glyph core band. */
const CORE = 0.22;

/** Text that sits on top of other text (overlap of glyph cores between unrelated elements). */
export function textOverlap(ctx: Ctx): RawFinding[] {
  const items: Item[] = [];
  for (const el of ctx.elements) {
    if (!hasOwnText(el) || !ctx.isVisible(el)) continue;
    if (ctx.effectiveOpacity(el) < 0.35 || el.closest('[aria-hidden="true"]')) continue;
    // Text hidden by overflow clipping (an ancestor's, or the element's own line clamp or max-height)
    // cannot collide with anything.
    const clip = ctx.textClipBox(el);
    const rects = ownTextRects(el)
      .map((r) => {
        const inset = r.height * CORE;
        const box = { left: r.left, right: r.right, top: r.top + inset, bottom: r.bottom - inset, height: r.height - 2 * inset };
        if (!clip) return box;
        const c = { left: Math.max(box.left, clip.left), right: Math.min(box.right, clip.right), top: Math.max(box.top, clip.top), bottom: Math.min(box.bottom, clip.bottom) };
        return { ...c, height: c.bottom - c.top };
      })
      .filter((r) => r.right > Math.max(0, r.left) && r.left < ctx.vw && r.bottom > r.top);
    if (rects.length) items.push({ el, rects });
  }

  const rows = new Map<number, Set<number>>();
  items.forEach((item, i) => {
    for (const r of item.rects) {
      for (let row = Math.floor(r.top / ROW); row <= Math.floor(r.bottom / ROW); row++) {
        let set = rows.get(row);
        if (!set) rows.set(row, (set = new Set()));
        set.add(i);
      }
    }
  });

  const seen = new Set<string>();
  const findings: RawFinding[] = [];
  for (const set of rows.values()) {
    const idx = [...set].sort((a, b) => a - b);
    for (let x = 0; x < idx.length; x++) {
      for (let y = x + 1; y < idx.length; y++) {
        const a = items[idx[x]];
        const b = items[idx[y]];
        const key = `${idx[x]}:${idx[y]}`;
        if (seen.has(key) || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        // A fixed layer (cookie banner, sticky bar) floating over page text is an overlay, not a
        // layout collision; fixed-coverage judges overlays. Compare only within the same layer.
        if (ctx.fixedAncestor(a.el) !== ctx.fixedAncestor(b.el)) continue;
        let best = 0;
        for (const ra of a.rects) {
          for (const rb of b.rects) {
            const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
            const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
            if (w >= 4 && h >= 0.3 * Math.min(ra.height, rb.height)) best = Math.max(best, w * h);
          }
        }
        if (!best) continue;
        seen.add(key);
        findings.push(
          ctx.finding(b.el, {
            rule: 'text-overlap',
            severity: 'error',
            message: `text of <${b.el.tagName.toLowerCase()}> overlaps text of ${readableSelector(a.el)}`,
            metric: best,
            evidence: { overlapArea: Math.round(best), viewportWidth: ctx.vw },
            related: readableSelector(a.el),
          }),
        );
      }
    }
  }
  return findings;
}
