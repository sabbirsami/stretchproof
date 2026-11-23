import type { RawFinding } from '../../shared/types.ts';
import type { Ctx } from '../context.ts';

export const TARGETS =
  'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=option]';

const MIN = 24;
const ADVISORY = 44;

function rectCircleDistance(cx: number, cy: number, r: DOMRect): number {
  const dx = Math.max(r.left - cx, 0, cx - r.right);
  const dy = Math.max(r.top - cy, 0, cy - r.bottom);
  return Math.hypot(dx, dy);
}

/** Inline links inside a sentence are exempt from WCAG 2.5.8. */
function isInlineInText(el: Element, ctx: Ctx): boolean {
  if (!ctx.style(el).display.startsWith('inline')) return false;
  const block = el.parentElement;
  if (!block) return false;
  const own = (el.textContent ?? '').trim().length;
  const around = (block.textContent ?? '').replace(/\s+/g, ' ').trim().length;
  return around - own >= 10;
}

/** WCAG 2.5.8 Target Size (Minimum), with spacing, inline, and user-agent exceptions. */
export function targetSize(ctx: Ctx): RawFinding[] {
  const all = Array.from(document.querySelectorAll(TARGETS)).filter((el) => {
    if ((el as HTMLButtonElement).disabled || el.closest('[inert]')) return false;
    if (el.parentElement?.closest(TARGETS)) return false; // outermost interactive element only
    if (ctx.style(el).pointerEvents === 'none' || !ctx.isVisible(el)) return false;
    const r = ctx.rect(el);
    return r.right > 0 && r.left < ctx.vw;
  });
  const info = all.map((el) => {
    const r = ctx.rect(el);
    const small = r.width < MIN - 0.5 || r.height < MIN - 0.5;
    return { el, r, small, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
  });

  const findings: RawFinding[] = [];
  for (const t of info) {
    const size = `${Math.round(t.r.width)}×${Math.round(t.r.height)}px`;
    const native = t.el.matches('input[type=checkbox],input[type=radio]') && ctx.style(t.el).appearance !== 'none';
    if (native || isInlineInText(t.el, ctx)) continue;
    if (t.small) {
      const crowded = info.some(
        (u) =>
          u !== t &&
          (rectCircleDistance(t.cx, t.cy, u.r) < MIN / 2 || (u.small && Math.hypot(t.cx - u.cx, t.cy - u.cy) < MIN)),
      );
      if (!crowded) continue;
      findings.push(
        ctx.finding(t.el, {
          rule: 'target-size',
          severity: 'warn',
          message: `<${t.el.tagName.toLowerCase()}> target is ${size} with neighbours closer than 24px (WCAG 2.5.8 needs 24×24px or spacing)`,
          metric: MIN - Math.min(t.r.width, t.r.height),
          evidence: { width: Math.round(t.r.width), height: Math.round(t.r.height), viewportWidth: ctx.vw },
          hints: ['enlarge the hit area with padding or min-width/min-height: 24px (44px recommended on touch)'],
        }),
      );
    } else if (ctx.touch && Math.min(t.r.width, t.r.height) < ADVISORY - 0.5) {
      findings.push(
        ctx.finding(t.el, {
          rule: 'target-size',
          severity: 'info',
          message: `<${t.el.tagName.toLowerCase()}> target is ${size}; 44×44px is recommended for touch`,
          metric: ADVISORY - Math.min(t.r.width, t.r.height),
          evidence: { width: Math.round(t.r.width), height: Math.round(t.r.height), viewportWidth: ctx.vw },
        }),
      );
    }
  }
  return findings;
}
