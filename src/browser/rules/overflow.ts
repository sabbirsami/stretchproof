import type { RawFinding } from '../../shared/types.ts';
import { type Ctx, hasOwnText, outermost, ownTextRects } from '../context.ts';

const MEDIA = new Set(['IMG', 'VIDEO', 'IFRAME', 'CANVAS', 'svg', 'SVG', 'PICTURE', 'EMBED', 'OBJECT']);

/** Why an element is wider than the viewport, in terms an agent can act on. */
export function causeHints(el: Element, ctx: Ctx): string[] {
  const hints: string[] = [];
  const s = ctx.style(el);
  const parent = el.parentElement;
  const ps = parent ? ctx.style(parent) : null;
  const r = ctx.rect(el);

  if (el.tagName === 'PRE' || s.whiteSpace === 'pre') hints.push('preformatted text (white-space: pre); give it overflow-x: auto or allow wrapping');
  else if (s.whiteSpace === 'nowrap') hints.push('white-space: nowrap keeps text on one line');
  if (el.tagName === 'TABLE') {
    hints.push('table wider than the viewport; wrap it in a horizontal scroll container');
    const cell = el.querySelector('td,th');
    if (cell && ctx.style(cell).whiteSpace === 'nowrap') hints.push('table cells use white-space: nowrap');
  } else if (s.overflowWrap === 'normal' && s.wordBreak === 'normal' && el.tagName !== 'PRE') {
    // Split each text node separately: textContent glues adjacent cells and inline elements together.
    let longWord: string | undefined;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(), i = 0; n && i < 100 && !longWord; n = walker.nextNode(), i++) {
      longWord = (n.textContent ?? '').split(/\s+/).find((w) => w.length >= 18);
    }
    if (longWord) hints.push(`long unbreakable word "${longWord.slice(0, 40)}" (allow overflow-wrap: anywhere)`);
  }
  if (ps && /flex/.test(ps.display) && s.minWidth === 'auto') {
    hints.push('flex item with min-width: auto cannot shrink below its content (min-width: 0)');
  }
  if (ps && /grid/.test(ps.display)) {
    const cols = ps.gridTemplateColumns;
    hints.push(`grid item; parent grid-template-columns: ${cols.length > 80 ? `${cols.slice(0, 80)}…` : cols}`);
  }
  const minW = Number.parseFloat(s.minWidth);
  if (Number.isFinite(minW) && minW > ctx.vw) hints.push(`min-width: ${Math.round(minW)}px is wider than the viewport`);
  if (MEDIA.has(el.tagName) && s.maxWidth === 'none') hints.push(`${el.tagName.toLowerCase()} without max-width: 100%`);
  if (el.tagName === 'CODE' && !hints.length) hints.push('inline code without wrapping; allow overflow-wrap: anywhere');
  if (s.transform && s.transform !== 'none') hints.push('element is transformed (translate/scale)');
  if (s.position === 'absolute') hints.push('absolutely positioned; check left/right offsets');
  if (Number.parseFloat(s.marginLeft) < 0 || Number.parseFloat(s.marginRight) < 0) hints.push('negative horizontal margin');
  if (parent && !hints.length) {
    const pr = ctx.rect(parent);
    if (r.width > pr.width + 1) hints.push(`width ${Math.round(r.width)}px exceeds its parent (${Math.round(pr.width)}px)`);
  }
  return hints;
}

/**
 * page-overflow, offscreen-left, content-cut-off.
 * Invisible elements still count for page-overflow because they still create scrolling.
 */
export function overflowRules(ctx: Ctx): RawFinding[] {
  const doc = document.documentElement;
  const vw = ctx.vw;
  const scrollWidth = Math.max(doc.scrollWidth, document.body?.scrollWidth ?? 0);
  const pageScrolls = !ctx.rootClipsX && scrollWidth > vw + 1;

  const over = new Set<Element>();
  const cut = new Set<Element>();
  const left = new Set<Element>();
  const textRight = new Map<Element, number>();

  for (const el of ctx.elements) {
    const box = ctx.rect(el);
    if (box.width === 0 && box.height === 0) continue;
    let r: { left: number; right: number } = box;
    // Block boxes can stay inside the viewport while their text spills out (long words, URLs).
    // A scroll container's own text overflow is reachable by scrolling it, so only visible-overflow boxes count.
    if (box.right <= vw + 1 && hasOwnText(el) && ctx.style(el).overflowX === 'visible' && el.scrollWidth > el.clientWidth + 1) {
      const rects = ownTextRects(el);
      if (rects.length) r = { left: box.left, right: Math.max(box.right, ...rects.map((t) => t.right)) };
      textRight.set(el, r.right);
    }
    const pastRight = r.right > vw + 1;
    const pastLeft = r.left < -1;
    if (!pastRight && !pastLeft) continue;
    if (ctx.clipAncestor(el)) continue;
    const fullyOut = r.left >= vw || r.right <= 0;

    if (ctx.fixedAncestor(el)) {
      // Fixed layers never scroll the page. Fully off-screen ones are closed drawers. When the page
      // already scrolls sideways, mobile browsers stretch fixed layers to the content width: that
      // is a consequence of the overflow culprit, which is reported instead.
      if (!fullyOut && !pageScrolls && ctx.isVisible(el)) cut.add(el);
      continue;
    }
    if (pastLeft && !fullyOut && ctx.isVisible(el)) left.add(el);
    if (pastRight) {
      if (pageScrolls) over.add(el);
      else if (ctx.rootClipsX && !fullyOut && ctx.isVisible(el)) cut.add(el);
    }
  }

  const findings: RawFinding[] = [];

  // Promote siblings that overflow together to their shared parent.
  const promote = (els: Element[]): Array<{ el: Element; count: number }> => {
    const byParent = new Map<Element, Element[]>();
    for (const el of els) {
      const p = el.parentElement;
      if (!p) continue;
      byParent.set(p, [...(byParent.get(p) ?? []), el]);
    }
    const out: Array<{ el: Element; count: number }> = [];
    for (const [parent, kids] of byParent) {
      // Only flex/grid parents own their children's widths; block-flow siblings overflow independently.
      const layout = /flex|grid/.test(ctx.style(parent).display);
      if (kids.length >= 2 && layout && !ctx.isRoot(parent)) out.push({ el: parent, count: kids.length });
      else for (const k of kids) out.push({ el: k, count: 0 });
    }
    return out;
  };

  const pastBy = (el: Element) => Math.max((textRight.get(el) ?? ctx.rect(el).right) - vw, 0);

  if (pageScrolls) {
    const culprits = promote(outermost(over));
    if (!culprits.length) {
      findings.push(
        ctx.finding(doc, {
          rule: 'page-overflow',
          severity: 'error',
          message: `page scrolls sideways by ${scrollWidth - vw}px but no element extends past the viewport (check pseudo-elements, margins, or 100vw)`,
          metric: scrollWidth - vw,
          evidence: { scrollWidth, viewportWidth: vw },
        }),
      );
    }
    for (const { el, count } of culprits) {
      const by = count ? Math.max(...Array.from(el.children).map(pastBy)) : pastBy(el);
      findings.push(
        ctx.finding(el, {
          rule: 'page-overflow',
          severity: 'error',
          message: count
            ? `${count} children of <${el.tagName.toLowerCase()}> extend up to ${Math.round(by)}px past the ${vw}px viewport`
            : `<${el.tagName.toLowerCase()}> extends ${Math.round(by)}px past the ${vw}px viewport`,
          metric: by,
          evidence: { overflowPx: Math.round(by), elementWidth: Math.round(ctx.rect(el).width), viewportWidth: vw, scrollWidth },
          hints: causeHints(count ? (el.children[0] ?? el) : el, ctx),
          count,
        }),
      );
    }
  }

  for (const { el, count } of promote(outermost(cut))) {
    const by = Math.round(pastBy(el));
    findings.push(
      ctx.finding(el, {
        rule: 'content-cut-off',
        severity: 'error',
        message: `<${el.tagName.toLowerCase()}> is cut off ${by}px past the right edge (overflow is clipped, so users cannot scroll to it)`,
        metric: by,
        evidence: { overflowPx: by, viewportWidth: vw, rootClipsX: ctx.rootClipsX },
        hints: causeHints(el, ctx),
        count,
      }),
    );
  }

  for (const el of outermost(left)) {
    const by = Math.round(-ctx.rect(el).left);
    findings.push(
      ctx.finding(el, {
        rule: 'offscreen-left',
        severity: 'error',
        message: `<${el.tagName.toLowerCase()}> starts ${by}px left of the viewport, where users cannot scroll`,
        metric: by,
        evidence: { offscreenPx: by, viewportWidth: vw },
        hints: causeHints(el, ctx),
      }),
    );
  }

  return findings;
}
