import type { RawFinding } from '../../shared/types.ts';
import type { Ctx } from '../context.ts';

const CLIPS = new Set(['hidden', 'clip']);
const FORM = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION']);

/** Text cut off by a container that hides overflow. */
export function textClipped(ctx: Ctx): RawFinding[] {
  const hits: Array<{ el: Element; finding: RawFinding }> = [];
  for (const el of ctx.elements) {
    if (FORM.has(el.tagName)) continue;
    const s = ctx.style(el);
    const clipX = CLIPS.has(s.overflowX);
    const clipY = CLIPS.has(s.overflowY);
    if (!clipX && !clipY) continue;
    const overX = el.scrollWidth > el.clientWidth + 1;
    const overY = el.scrollHeight > el.clientHeight + 1;
    if (!(clipX && overX) && !(clipY && overY)) continue;
    if (!ctx.isVisible(el)) continue;

    const box = ctx.rect(el);
    const pad = {
      left: box.left + Number.parseFloat(s.borderLeftWidth),
      right: box.right - Number.parseFloat(s.borderRightWidth),
      top: box.top + Number.parseFloat(s.borderTopWidth),
      bottom: box.bottom - Number.parseFloat(s.borderBottomWidth),
    };
    const tolerance = Number.parseFloat(s.fontSize) * 1.2 * 0.25;

    let worst = 0;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let n = walker.nextNode(), i = 0; n && i < 200; n = walker.nextNode(), i++) {
      if (!(n.textContent ?? '').trim()) continue;
      const parent = n.parentElement;
      if (!parent || (parent !== el && !ctx.isVisible(parent))) continue;
      // Decorative text hidden from assistive tech (cropped wordmarks) is clipped on purpose.
      if (parent.closest('[aria-hidden="true"]')) continue;
      range.selectNodeContents(n);
      for (const r of Array.from(range.getClientRects())) {
        if (clipX && overX) worst = Math.max(worst, r.right - pad.right, pad.left - r.left);
        if (clipY && overY) worst = Math.max(worst, r.bottom - pad.bottom);
      }
    }
    if (worst <= tolerance) continue;

    const ellipsis = s.textOverflow === 'ellipsis';
    const clamp = (s as CSSStyleDeclaration & { webkitLineClamp?: string }).webkitLineClamp;
    const clamped = Boolean(clamp && clamp !== 'none');
    const ticker = s.whiteSpace === 'nowrap' && el.scrollWidth > el.clientWidth * 1.5 && !ellipsis;
    const intentional = ellipsis || clamped || ticker;
    const why = ellipsis ? 'truncated with an ellipsis' : clamped ? 'clamped to a fixed number of lines' : ticker ? 'a scrolling ticker row' : '';
    hits.push({
      el,
      finding: ctx.finding(el, {
        rule: 'text-clipped',
        severity: intentional ? 'info' : 'warn',
        message: intentional
          ? `text in <${el.tagName.toLowerCase()}> is ${why}`
          : `text in <${el.tagName.toLowerCase()}> is cut off by ${Math.round(worst)}px (overflow: hidden)`,
        metric: worst,
        evidence: { clippedPx: Math.round(worst), viewportWidth: ctx.vw, overflowX: s.overflowX, overflowY: s.overflowY },
        hints: intentional
          ? []
          : [overY && clipY ? 'fixed height with hidden overflow; let the height grow (min-height) at this width' : 'fixed width with hidden overflow; allow wrapping'],
      }),
    });
  }
  // Keep the innermost clipping container for each piece of text.
  return hits.filter((h) => !hits.some((o) => o !== h && h.el.contains(o.el))).map((h) => h.finding);
}
