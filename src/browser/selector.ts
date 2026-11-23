// Selectors for findings. `structural` ignores classes so fixes that edit
// classes keep an issue's identity; `readable` is for humans and agents.

const LANDMARKS = new Set(['HEADER', 'NAV', 'MAIN', 'FOOTER', 'ASIDE']);

export function isStableId(id: string): boolean {
  if (!id || id.length > 40) return false;
  if (/\d{4,}|^:|^radix-|^headlessui-|^react-|^mui-|^rc-|^[a-f0-9-]{12,}$/i.test(id)) return false;
  return /^[A-Za-z][\w-]*$/.test(id);
}

const HASHED = [
  /^(css|sc|jsx|emotion|svelte|astro|tw)-[a-z0-9]{4,}$/i,
  /__[A-Za-z0-9_-]{5}$/, // CSS modules: Button_root__a1B2c
  /^_[a-z0-9]{5,}$/i,
  /^[a-z]{1,3}[A-Z0-9][A-Za-z0-9]{4,}$/, // short hashed class names
];

export function stableClasses(el: Element, limit = 3): string[] {
  const out: string[] = [];
  for (const c of Array.from(el.classList)) {
    if (c.length > 48 || HASHED.some((re) => re.test(c))) continue;
    out.push(c);
    if (out.length >= limit) break;
  }
  return out;
}

function nthOfType(el: Element): number {
  let n = 1;
  for (let s = el.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === el.tagName) n++;
  return n;
}

function hasSameTypeSiblings(el: Element): boolean {
  const parent = el.parentElement;
  if (!parent) return false;
  let count = 0;
  for (const c of Array.from(parent.children)) if (c.tagName === el.tagName && ++count > 1) return true;
  return false;
}

const tagOf = (el: Element) => el.tagName.toLowerCase();

function isAnchor(el: Element): string | null {
  if (el.id && isStableId(el.id)) return `#${CSS.escape(el.id)}`;
  return null;
}

/** Class-independent path from the nearest stable id or landmark. */
export function structuralPath(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const anchor = isAnchor(cur);
    if (anchor) {
      parts.unshift(anchor);
      return parts.join('>');
    }
    if (LANDMARKS.has(cur.tagName) && !hasSameTypeSiblings(cur)) {
      parts.unshift(tagOf(cur));
      return parts.join('>');
    }
    parts.unshift(`${tagOf(cur)}${nthOfType(cur)}`);
    cur = cur.parentElement;
  }
  parts.unshift(cur === document.documentElement ? 'html' : 'body');
  return parts.join('>');
}

/** Unique, queryable path from <html>. */
export function domPath(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur && cur !== document.documentElement) {
    const anchor = isAnchor(cur);
    if (anchor && document.querySelectorAll(anchor).length === 1) {
      parts.unshift(anchor);
      return parts.join(' > ');
    }
    parts.unshift(`${tagOf(cur)}:nth-of-type(${nthOfType(cur)})`);
    cur = cur.parentElement;
  }
  parts.unshift('html');
  return parts.join(' > ');
}

function readableSegment(el: Element): string {
  const anchor = isAnchor(el);
  if (anchor) return anchor;
  const classes = stableClasses(el);
  let seg = tagOf(el) + classes.map((c) => `.${CSS.escape(c)}`).join('');
  if (!classes.length && hasSameTypeSiblings(el)) seg += `:nth-of-type(${nthOfType(el)})`;
  return seg;
}

/** Short human-readable selector: up to four levels, stopping at a stable id. */
export function readableSelector(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  for (let depth = 0; cur && depth < 4; depth++) {
    if (cur === document.body || cur === document.documentElement) {
      if (!parts.length) parts.unshift(tagOf(cur));
      break;
    }
    const seg = readableSegment(cur);
    parts.unshift(seg);
    if (seg.startsWith('#')) break;
    cur = cur.parentElement;
  }
  return parts.join(' > ');
}

/** Visible text (text nodes joined with spaces), else the accessible label, alt, or title. */
export function textSnippet(el: Element, max = 80): string {
  const parts: string[] = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let length = 0;
  for (let n = walker.nextNode(); n && length < max * 2; n = walker.nextNode()) {
    const t = (n.textContent ?? '').trim();
    if (t) {
      parts.push(t);
      length += t.length + 1;
    }
  }
  const text = parts.join(' ').replace(/\s+/g, ' ').trim();
  const label = el.getAttribute('aria-label') ?? el.getAttribute('alt') ?? el.getAttribute('title') ?? '';
  return (text || label.trim()).slice(0, max);
}
