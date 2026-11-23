import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const PAGE_EXT = /\.(tsx|jsx|ts|js|mdx|md|astro|svelte|vue|html)$/;

const isDynamic = (seg: string) => /^\[.*\]$/.test(seg) || seg.startsWith(':');
const isGroup = (seg: string) => /^\(.*\)$/.test(seg);

function toRoute(segs: string[]): string | null {
  const out: string[] = [];
  for (const seg of segs) {
    if (!seg || isGroup(seg)) continue;
    if (isDynamic(seg) || seg.startsWith('@') || seg.startsWith('_') || seg.startsWith('(.')) return null;
    out.push(seg);
  }
  return `/${out.join('/')}`;
}

/** Map a project file to the static route it renders, or null for shared code and dynamic routes. */
export function fileToRoute(file: string): string | null {
  const p = file.split(sep).join('/').replace(/^\.\//, '');
  // Next.js app router (also src/app)
  let m = /^(?:src\/)?app\/(.*?)\/?page\.(tsx|jsx|ts|js|mdx)$/.exec(p) ?? /^(?:src\/)?app\/()page\.(tsx|jsx|ts|js|mdx)$/.exec(p);
  if (m) return toRoute(m[1].split('/'));
  // SvelteKit
  m = /^src\/routes\/(.*?)\/?\+page\.svelte$/.exec(p) ?? /^src\/routes\/()\+page\.svelte$/.exec(p);
  if (m) return toRoute(m[1].split('/'));
  // Next.js pages router and Astro pages
  m = /^(?:src\/)?pages\/(.+)$/.exec(p);
  if (m && PAGE_EXT.test(m[1])) {
    const segs = m[1].replace(PAGE_EXT, '').split('/');
    if (segs[0] === 'api' || segs.some((s) => /^_(app|document|error)$/.test(s))) return null;
    if (segs.at(-1) === 'index') segs.pop();
    return toRoute(segs);
  }
  return null;
}

/** Static routes declared by framework file layouts under a project root. */
export function fileRoutes(root: string, max = 200): string[] {
  const roots = ['app', 'src/app', 'pages', 'src/pages', 'src/routes'].filter((d) => existsSync(join(root, d)));
  const routes = new Set<string>();
  const walk = (dir: string, depth: number) => {
    if (depth > 10 || routes.size >= max) return;
    for (const name of readdirSync(dir).sort()) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full, depth + 1);
      else {
        const route = fileToRoute(relative(root, full));
        if (route) routes.add(route);
      }
    }
  };
  for (const r of roots) walk(join(root, r), 0);
  return [...routes].sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b));
}
