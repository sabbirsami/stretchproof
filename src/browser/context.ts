import type { MeasureOptions, RawFinding, RuleId, Severity } from '../shared/types.ts';
import { devSourceHints } from './locator.ts';
import { domPath, readableSelector, stableClasses, structuralPath, textSnippet } from './selector.ts';

export const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'LINK', 'META', 'HEAD', 'TITLE', 'BR', 'WBR', 'SOURCE', 'TRACK', 'PARAM',
]);

export interface FindingInput {
  rule: RuleId;
  severity: Severity;
  message: string;
  metric: number;
  evidence?: Record<string, string | number | boolean>;
  hints?: string[];
  count?: number;
  related?: string;
}

/** Shared, cached layout facts for one measurement at one width. */
export class Ctx {
  readonly vw: number;
  readonly vh: number;
  readonly touch: boolean;
  readonly rootClipsX: boolean;
  readonly elements: Element[];
  private styles = new Map<Element, CSSStyleDeclaration>();
  private rects = new Map<Element, DOMRect>();
  private visible = new Map<Element, boolean>();
  private clipAnc = new Map<Element, Element | null>();
  private fixedAnc = new Map<Element, Element | null>();
  private opacity = new Map<Element, number>();
  private hidden = new Map<Element, boolean>();

  constructor(readonly opts: MeasureOptions) {
    const root = document.documentElement;
    this.vw = root.clientWidth;
    this.vh = root.clientHeight;
    this.touch = opts.touch;
    const clips = (el: Element | null) => {
      if (!el) return false;
      const x = getComputedStyle(el).overflowX;
      return x === 'hidden' || x === 'clip';
    };
    this.rootClipsX = clips(root) || clips(document.body);
    this.elements = Array.from(document.body?.querySelectorAll('*') ?? []).filter(
      (el) => !SKIP_TAGS.has(el.tagName) && !(el instanceof SVGElement && el.ownerSVGElement),
    );
  }

  style(el: Element): CSSStyleDeclaration {
    let s = this.styles.get(el);
    if (!s) this.styles.set(el, (s = getComputedStyle(el)));
    return s;
  }

  rect(el: Element): DOMRect {
    let r = this.rects.get(el);
    if (!r) this.rects.set(el, (r = el.getBoundingClientRect()));
    return r;
  }

  isRoot(el: Element | null): boolean {
    return !el || el === document.body || el === document.documentElement;
  }

  /** Nearest non-root ancestor that clips or scrolls horizontally. */
  clipAncestor(el: Element): Element | null {
    if (this.clipAnc.has(el)) return this.clipAnc.get(el)!;
    const parent = el.parentElement;
    let result: Element | null = null;
    if (!this.isRoot(parent)) {
      const x = this.style(parent!).overflowX;
      result = x !== 'visible' ? parent! : this.clipAncestor(parent!);
    }
    this.clipAnc.set(el, result);
    return result;
  }

  /** The element itself or nearest ancestor with position: fixed. */
  fixedAncestor(el: Element): Element | null {
    if (this.fixedAnc.has(el)) return this.fixedAnc.get(el)!;
    let result: Element | null = null;
    if (this.style(el).position === 'fixed') result = el;
    else if (!this.isRoot(el.parentElement)) result = this.fixedAncestor(el.parentElement!);
    this.fixedAnc.set(el, result);
    return result;
  }

  /** True when the element or an ancestor hides it with a tiny clip box (screen-reader-only patterns). */
  private clippedAway(el: Element): boolean {
    if (this.hidden.has(el)) return this.hidden.get(el)!;
    const s = this.style(el);
    let result = false;
    if (s.clip && s.clip !== 'auto' && /rect\(\s*0(px)?[\s,]+0/.test(s.clip)) result = true;
    else if (s.clipPath && /inset\(\s*(50%|100%)/.test(s.clipPath)) result = true;
    else if (s.overflow !== 'visible') {
      const r = this.rect(el);
      if (r.width <= 1 || r.height <= 1) result = true;
    }
    if (!result && !this.isRoot(el.parentElement)) result = this.clippedAway(el.parentElement!);
    this.hidden.set(el, result);
    return result;
  }

  /** What a sighted user can see: rendered, non-transparent, not clipped away. */
  isVisible(el: Element): boolean {
    if (this.visible.has(el)) return this.visible.get(el)!;
    const r = this.rect(el);
    let v = r.width > 1 || r.height > 1;
    if (v && r.width * r.height === 0 && el.tagName !== 'BR') v = false;
    if (v && typeof (el as HTMLElement).checkVisibility === 'function') {
      v = (el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true } as CheckVisibilityOptions);
    }
    if (v) v = !this.clippedAway(el);
    this.visible.set(el, v);
    return v;
  }

  private clipBoxes = new Map<Element, { left: number; right: number; top: number; bottom: number } | null>();

  /** Visible area left by ancestors that clip overflow (null when nothing clips). */
  clipBox(el: Element): { left: number; right: number; top: number; bottom: number } | null {
    if (this.clipBoxes.has(el)) return this.clipBoxes.get(el)!;
    const parent = el.parentElement;
    let box: { left: number; right: number; top: number; bottom: number } | null = null;
    if (!this.isRoot(parent)) box = this.withOwnClip(parent!, this.clipBox(parent!));
    this.clipBoxes.set(el, box);
    return box;
  }

  /**
   * Visible area for the element's own text: its ancestors' clip box, narrowed by the element's own
   * overflow clip. A line-clamped or max-height paragraph hides its extra lines itself; those lines
   * are still laid out, so without this they would be measured where nobody can see them.
   */
  textClipBox(el: Element): { left: number; right: number; top: number; bottom: number } | null {
    return this.isRoot(el) ? this.clipBox(el) : this.withOwnClip(el, this.clipBox(el));
  }

  /** `box` narrowed to the element's border box on each axis where the element clips overflow. */
  private withOwnClip(el: Element, box: { left: number; right: number; top: number; bottom: number } | null) {
    const s = this.style(el);
    if (s.overflowX === 'visible' && s.overflowY === 'visible') return box;
    const r = this.rect(el);
    const own = {
      left: s.overflowX !== 'visible' ? r.left : -Infinity,
      right: s.overflowX !== 'visible' ? r.right : Infinity,
      top: s.overflowY !== 'visible' ? r.top : -Infinity,
      bottom: s.overflowY !== 'visible' ? r.bottom : Infinity,
    };
    return box
      ? { left: Math.max(box.left, own.left), right: Math.min(box.right, own.right), top: Math.max(box.top, own.top), bottom: Math.min(box.bottom, own.bottom) }
      : own;
  }

  /** Product of opacities up the ancestor chain. */
  effectiveOpacity(el: Element): number {
    if (this.opacity.has(el)) return this.opacity.get(el)!;
    const own = Number.parseFloat(this.style(el).opacity || '1');
    const parent = el.parentElement;
    const result = own * (parent && parent !== document.documentElement ? this.effectiveOpacity(parent) : 1);
    this.opacity.set(el, result);
    return result;
  }

  finding(el: Element, input: FindingInput): RawFinding {
    return {
      rule: input.rule,
      severity: input.severity,
      message: input.message,
      selector: readableSelector(el),
      structural: structuralPath(el),
      domPath: domPath(el),
      tag: el.tagName.toLowerCase(),
      classes: stableClasses(el, 12),
      text: textSnippet(el),
      metric: Math.round(input.metric),
      evidence: input.evidence ?? {},
      hints: input.hints ?? [],
      source: devSourceHints(el),
      ...(input.count ? { count: input.count } : {}),
      ...(input.related ? { related: input.related } : {}),
    };
  }
}

/** Keep only elements whose parent is not also in the set. */
export function outermost(els: Iterable<Element>): Element[] {
  const set = new Set(els);
  return [...set].filter((el) => {
    for (let p = el.parentElement; p; p = p.parentElement) if (set.has(p)) return false;
    return true;
  });
}

export function hasOwnText(el: Element): boolean {
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType === Node.TEXT_NODE && (n.textContent ?? '').trim()) return true;
  }
  return false;
}

export function ownText(el: Element): string {
  let t = '';
  for (const n of Array.from(el.childNodes)) if (n.nodeType === Node.TEXT_NODE) t += n.textContent ?? '';
  return t.replace(/\s+/g, ' ').trim();
}

/** Client rects of an element's direct text nodes. */
export function ownTextRects(el: Element): DOMRect[] {
  const rects: DOMRect[] = [];
  const range = document.createRange();
  for (const n of Array.from(el.childNodes)) {
    if (n.nodeType !== Node.TEXT_NODE || !(n.textContent ?? '').trim()) continue;
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) if (r.width > 0 && r.height > 0) rects.push(r);
  }
  return rects;
}
