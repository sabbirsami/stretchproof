import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import type { Issue, SourceHint } from '../types.ts';

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.next', '.nuxt', '.svelte-kit', '.astro', '.turbo', '.vercel', '.output', '.cache', '.stretchproof',
  'dist', 'build', 'out', 'coverage', 'public', 'vendor', '.playwright-mcp', 'test-results',
]);
const EXTS = new Set(['.tsx', '.jsx', '.ts', '.js', '.mjs', '.vue', '.svelte', '.astro', '.html', '.mdx', '.css', '.scss', '.php', '.erb', '.hbs', '.liquid']);

/** Utility classes too common to point at a specific file. */
const COMMON = new Set(
  'flex grid block inline-block inline-flex hidden relative absolute fixed sticky static w-full h-full w-auto h-auto mx-auto my-auto container items-center items-start items-end justify-center justify-between justify-start justify-end text-center text-left text-right font-bold font-semibold font-medium flex-col flex-row flex-wrap gap-2 gap-4 gap-6 gap-8 p-2 p-4 p-6 p-8 px-4 py-2 py-4 rounded rounded-md rounded-lg shadow overflow-hidden truncate uppercase'.split(' '),
);

export interface SourceFile {
  path: string;
  lines: string[];
  text: string;
}

function gitignoredDirs(root: string): Set<string> {
  const out = new Set<string>();
  const file = join(root, '.gitignore');
  if (!existsSync(file)) return out;
  for (const raw of readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim().replace(/^\//, '').replace(/\/$/, '');
    if (line && !line.startsWith('#') && !/[*!?[]/.test(line) && !line.includes('/')) out.add(line);
  }
  return out;
}

export function listSourceFiles(root: string, max = 5000): SourceFile[] {
  const ignored = gitignoredDirs(root);
  const files: SourceFile[] = [];
  const walk = (dir: string, depth: number) => {
    if (depth > 12 || files.length >= max) return;
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries.sort()) {
      if (files.length >= max) return;
      const full = join(dir, name);
      let st;
      try {
        st = statSync(full);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (SKIP_DIRS.has(name) || ignored.has(name) || name.startsWith('.')) continue;
        walk(full, depth + 1);
      } else if (EXTS.has(extname(name)) && st.size < 512_000 && !name.endsWith('.d.ts') && !/\.min\.(js|css)$/.test(name)) {
        const text = readFileSync(full, 'utf8');
        files.push({ path: relative(root, full).split(sep).join('/'), lines: text.split('\n'), text });
      }
    }
  };
  walk(root, 0);
  return files;
}

interface Token {
  value: string;
  weight: number;
  kind: 'class' | 'text' | 'component';
}

function tokensFor(issue: Issue): Token[] {
  const tokens: Token[] = [];
  for (const c of issue.classes) {
    if (COMMON.has(c)) continue;
    const distinctive = c.length >= 12 || /[[\]:/]/.test(c) || /-\d{2,}/.test(c);
    tokens.push({ value: c, weight: distinctive ? 3 : 2, kind: 'class' });
  }
  const text = issue.text.replace(/\s+/g, ' ').trim();
  if (text.length >= 8) tokens.push({ value: text.slice(0, 32).trim(), weight: 5, kind: 'text' });
  for (const hint of issue.source) {
    if (hint.component) for (const name of hint.component.split(' < ').slice(0, 1)) tokens.push({ value: name, weight: 8, kind: 'component' });
  }
  return tokens;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function matcher(t: Token): RegExp {
  if (t.kind === 'class') return new RegExp(`(^|[\\s"'\`{])${escape(t.value)}(?=$|[\\s"'\`}])`);
  if (t.kind === 'component') return new RegExp(`(function|const|class|let)\\s+${escape(t.value)}\\b|export\\s+default\\s+function\\s+${escape(t.value)}\\b`);
  return new RegExp(escape(t.value));
}

/** Rank project files by how many of the issue's classes, text, and component names they contain. */
export function searchSource(issue: Issue, files: SourceFile[], limit = 3): SourceHint[] {
  const tokens = tokensFor(issue);
  if (!tokens.length) return [];
  const res = tokens.map((t) => ({ t, re: matcher(t) }));
  const scored: SourceHint[] = [];
  for (const f of files) {
    let score = 0;
    const hits = res.filter(({ re }) => re.test(f.text));
    if (!hits.length) continue;
    for (const { t } of hits) score += t.weight;
    if (score < 2) continue;
    let bestLine = 0;
    let bestCount = -1;
    f.lines.forEach((line, i) => {
      const n = hits.reduce((acc, { re }) => acc + (re.test(line) ? 1 : 0), 0);
      if (n > bestCount) {
        bestCount = n;
        bestLine = i + 1;
      }
    });
    scored.push({ via: 'search', file: f.path, line: bestLine, score });
  }
  // A weak match (one plain class) only counts when it is the only file that matches.
  const strong = scored.filter((h) => (h.score ?? 0) >= 3);
  const kept = strong.length ? strong : scored.length === 1 ? scored : [];
  return kept.sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.file!.localeCompare(b.file!)).slice(0, limit);
}

/** Make framework file paths project-relative when they point inside the project. */
export function relativize(hint: SourceHint, root: string): SourceHint {
  if (!hint.file) return hint;
  let file = hint.file.replace(/^webpack:\/\/[^/]*\//, '').replace(/^file:\/\//, '');
  if (isAbsolute(file)) {
    const rel = relative(root, file);
    if (!rel.startsWith('..')) file = rel.split(sep).join('/');
  }
  return { ...hint, file };
}
