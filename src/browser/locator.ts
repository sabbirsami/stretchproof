import type { SourceHint } from '../shared/types.ts';

type Any = Record<string, unknown> & { [k: string]: any };

function componentName(owner: Any | null | undefined): string | undefined {
  if (!owner) return undefined;
  if (typeof owner.name === 'string' && owner.name) return owner.name; // server component info
  const t = owner.type as Any | undefined;
  if (!t) return undefined;
  const name = (t.displayName as string) || (t.name as string) || (t.render?.displayName as string) || (t.render?.name as string);
  return name && !/^(Anonymous|_c\d*)$/.test(name) ? name : undefined;
}

function reactHints(el: Element): SourceHint[] {
  for (let cur: Element | null = el, depth = 0; cur && depth < 4; cur = cur.parentElement, depth++) {
    const key = Object.keys(cur).find((k) => k.startsWith('__reactFiber$'));
    if (!key) continue;
    const fiber = (cur as unknown as Any)[key] as Any;
    const hints: SourceHint[] = [];
    const src = (fiber._debugSource ?? fiber._debugOwner?._debugSource) as { fileName?: string; lineNumber?: number } | undefined;
    const names: string[] = [];
    for (let o = fiber._debugOwner as Any | null, i = 0; o && i < 3; o = o._debugOwner ?? o.owner ?? null, i++) {
      const n = componentName(o);
      if (n && !names.includes(n)) names.push(n);
    }
    if (src?.fileName) hints.push({ via: 'react', file: src.fileName, line: src.lineNumber, component: names[0] });
    else if (names.length) hints.push({ via: 'react', component: names.join(' < ') });
    return hints;
  }
  return [];
}

function vueHints(el: Element): SourceHint[] {
  for (let cur: Element | null = el; cur; cur = cur.parentElement) {
    const inst = (cur as unknown as Any).__vueParentComponent as Any | undefined;
    if (inst?.type) {
      const file = inst.type.__file as string | undefined;
      const component = (inst.type.__name as string) || (inst.type.name as string) || undefined;
      if (file || component) return [{ via: 'vue', file, component }];
    }
  }
  return [];
}

function svelteHints(el: Element): SourceHint[] {
  for (let cur: Element | null = el; cur; cur = cur.parentElement) {
    const meta = (cur as unknown as Any).__svelte_meta as Any | undefined;
    if (meta?.loc?.file) return [{ via: 'svelte', file: meta.loc.file, line: (meta.loc.line ?? 0) + 1 }];
  }
  return [];
}

function astroHints(el: Element): SourceHint[] {
  const host = el.closest('[data-astro-source-file]');
  if (!host) return [];
  const file = host.getAttribute('data-astro-source-file') ?? undefined;
  const loc = host.getAttribute('data-astro-source-loc');
  const line = loc ? Number.parseInt(loc, 10) : undefined;
  return [{ via: 'astro', file, line: Number.isFinite(line) ? line : undefined }];
}

/** Framework development metadata pointing at the code that rendered an element. */
export function devSourceHints(el: Element): SourceHint[] {
  try {
    return [...reactHints(el), ...vueHints(el), ...svelteHints(el), ...astroHints(el)].slice(0, 2);
  } catch {
    return [];
  }
}
