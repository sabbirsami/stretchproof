// Fix sessions and the "edited without a checkpoint" audit. Plain Node, no dependencies.
// Shared by the CLI (`checkpoint start|status|clear`, `scan --only`) and the OpenCode
// checkpoint gate, so the rule for "this edit was protected" is the same everywhere.
//
// A file changed during a fix session is protected when a checkpoint that lists it was saved
// after the session started and before the file was last written. Anything else could not be
// rolled back by `stretchproof checkpoint restore`.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';

export const SESSION_FILE = 'fix-session.json';
/** Files a fix may touch: markup, styles, components and the JS/TS configs that drive styling. */
export const SOURCE_EXT = new Set(['.tsx', '.jsx', '.vue', '.svelte', '.astro', '.html', '.htm', '.css', '.scss', '.sass', '.less', '.styl', '.pcss', '.mdx', '.js', '.ts', '.mjs', '.cjs', '.mts', '.cts']);
// Generated, vendored and tool folders, plus everything stretchproof itself writes.
const SKIP = /(^|\/)(node_modules|\.next|\.nuxt|\.svelte-kit|\.astro|\.output|\.vercel|\.turbo|\.cache|dist|build|out|coverage|\.git|\.stretchproof|stretchproof-report)(\/|$)/;
// Coarse filesystems store modification times in whole seconds (HFS+) or two seconds (FAT).
// A checkpoint saved up to this long after a write still counts as saved before it.
export const MTIME_SLACK_MS = 2000;

const toPosix = (p) => p.split(sep).join('/');

function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return null;
  }
}

/** The current fix session, or null. `startedAtMs` is a number of milliseconds since the epoch. */
export function readSession(project) {
  const s = readJson(join(project, '.stretchproof', SESSION_FILE));
  const startedAtMs = s && Date.parse(s.startedAt);
  return Number.isFinite(startedAtMs) ? { ...s, startedAtMs } : null;
}

/** Every readable checkpoint: id, creation time and the project-relative (posix) paths it holds. */
export function readCheckpoints(project) {
  const dir = join(project, '.stretchproof', 'checkpoints');
  let ids = [];
  try {
    ids = readdirSync(dir);
  } catch {
    return [];
  }
  const out = [];
  for (const id of ids) {
    const m = readJson(join(dir, id, 'manifest.json'));
    const createdAtMs = m && Date.parse(m.createdAt);
    if (!Number.isFinite(createdAtMs) || !Array.isArray(m.files)) continue;
    out.push({ id, createdAtMs, files: new Set(m.files.filter((f) => f && typeof f.path === 'string').map((f) => toPosix(f.path))) });
  }
  return out.sort((a, b) => a.createdAtMs - b.createdAtMs);
}

/** Is `rel` (posix, project-relative) a file the audit and the gate care about? */
export function isSourceFile(rel) {
  return SOURCE_EXT.has(extname(rel).toLowerCase()) && !SKIP.test(rel);
}

/** Source files written after `since` (ms). git (modified + untracked, honouring .gitignore) when available, else a bounded walk. */
export function changedSince(project, since) {
  let candidates = null;
  try {
    const out = execFileSync('git', ['ls-files', '-m', '-o', '--exclude-standard', '-z'], { cwd: project, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000 });
    candidates = out.split('\0').filter(Boolean);
  } catch {
    candidates = [];
    const walk = (dir, depth) => {
      if (depth > 8 || candidates.length > 5000) return;
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        const rel = toPosix(relative(project, full));
        if (SKIP.test(rel) || name.startsWith('.')) continue;
        if (statSync(full).isDirectory()) walk(full, depth + 1);
        else candidates.push(rel);
      }
    };
    try {
      walk(project, 0);
    } catch {
      // keep what was found
    }
  }
  const out = [];
  for (const rel of candidates) {
    if (!isSourceFile(rel)) continue;
    try {
      const st = statSync(join(project, rel));
      if (st.isFile() && st.mtimeMs > since) out.push({ file: rel, mtimeMs: st.mtimeMs });
    } catch {
      // deleted since git listed it
    }
  }
  return out.sort((a, b) => a.file.localeCompare(b.file));
}

/**
 * Which files changed after `since` without a checkpoint saved first.
 * Returns { changed: string[], unprotected: Array<{ file, reason }>, checkpoints: number }.
 */
export function audit(project, since, changed = changedSince(project, since)) {
  const cps = readCheckpoints(project).filter((c) => c.createdAtMs >= since);
  const unprotected = [];
  for (const { file, mtimeMs } of changed) {
    const listing = cps.filter((c) => c.files.has(file));
    if (!listing.length) unprotected.push({ file, reason: 'no checkpoint lists it' });
    else if (!listing.some((c) => c.createdAtMs <= mtimeMs + MTIME_SLACK_MS)) unprotected.push({ file, reason: 'its checkpoint was saved after the edit, so it holds the edited version' });
  }
  return { changed: changed.map((c) => c.file), unprotected, checkpoints: cps.length };
}

/** For the gate, before an edit: has a checkpoint listing `rel` been saved since `since`? */
export function isCovered(project, since, rel) {
  return readCheckpoints(project).some((c) => c.createdAtMs >= since && c.files.has(rel));
}

/** Next free `fix-<n>` id for a suggestion. */
export function nextFixId(project) {
  const used = new Set(readCheckpoints(project).map((c) => c.id));
  let n = 1;
  while (used.has(`fix-${n}`)) n++;
  return `fix-${n}`;
}

/** One line per unprotected file, for CLI output. */
export function unprotectedLines(unprotected) {
  return unprotected.map((u) => `UNPROTECTED ${u.file}: changed during the fix with no checkpoint saved first (${u.reason}); only git can undo it`);
}
