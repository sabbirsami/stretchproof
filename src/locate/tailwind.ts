import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SourceFile } from './search.ts';

export const TAILWIND_DEFAULTS: Record<string, number> = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 };

const toPx = (value: string): number | null => {
  const m = /^\s*([\d.]+)\s*(px|rem|em)?\s*$/.exec(value);
  if (!m) return null;
  const n = Number.parseFloat(m[1]);
  return Math.round(m[2] === 'rem' || m[2] === 'em' ? n * 16 : n);
};

function hasTailwindDep(root: string): boolean {
  try {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    return Boolean({ ...pkg.dependencies, ...pkg.devDependencies }.tailwindcss);
  } catch {
    return false;
  }
}

/** Tailwind breakpoints (name → px) for a project, or null when Tailwind is not used. */
export function readTailwindBreakpoints(root: string, files: SourceFile[]): Record<string, number> | null {
  // Tailwind v4: CSS-first config.
  const v4 = files.filter((f) => f.path.endsWith('.css') && /@import\s+["']tailwindcss["']/.test(f.text));
  if (v4.length) {
    let bps: Record<string, number> = { ...TAILWIND_DEFAULTS };
    for (const f of v4) {
      for (const block of f.text.matchAll(/@theme[^{]*\{([\s\S]*?)\}/g)) {
        if (/--breakpoint-\*\s*:\s*initial/.test(block[1])) bps = {};
        for (const m of block[1].matchAll(/--breakpoint-([\w-]+)\s*:\s*([^;]+);/g)) {
          if (m[1] === '*') continue;
          const px = toPx(m[2]);
          if (px) bps[m[1]] = px;
        }
      }
    }
    return bps;
  }
  // Tailwind v3: JS config with optional screens override.
  for (const name of ['tailwind.config.ts', 'tailwind.config.js', 'tailwind.config.mjs', 'tailwind.config.cjs']) {
    const path = join(root, name);
    if (!existsSync(path)) continue;
    const text = readFileSync(path, 'utf8');
    const extend = /extend\s*:\s*\{[\s\S]*?screens\s*:\s*\{([^}]*)\}/.exec(text);
    const direct = /theme\s*:\s*\{\s*screens\s*:\s*\{([^}]*)\}/.exec(text);
    const parse = (body: string) => {
      const out: Record<string, number> = {};
      for (const m of body.matchAll(/['"]?([\w-]+)['"]?\s*:\s*['"]([\d.]+(?:px|rem|em))['"]/g)) {
        const px = toPx(m[2]);
        if (px) out[m[1]] = px;
      }
      return out;
    };
    if (direct) return parse(direct[1]);
    return { ...TAILWIND_DEFAULTS, ...(extend ? parse(extend[1]) : {}) };
  }
  return hasTailwindDep(root) ? { ...TAILWIND_DEFAULTS } : null;
}

/** Describe width ranges with breakpoint names: "below md", "sm to md", "lg and up". */
export function breakpointLabel(ranges: Array<[number, number]>, bps: Record<string, number>): string {
  const sorted = Object.entries(bps).sort((a, b) => a[1] - b[1]);
  if (!sorted.length) return '';
  const label = ([start, end]: [number, number]) => {
    const from = [...sorted].reverse().find(([, px]) => px <= start);
    const to = sorted.find(([, px]) => px > end);
    if (!from && !to) return 'all widths';
    if (!from) return `below ${to![0]}`;
    if (!to) return `${from[0]} and up`;
    return from[0] === to[0] ? from[0] : `${from[0]} to below ${to[0]}`;
  };
  return ranges.map(label).join(', ');
}
