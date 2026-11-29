// Guard logic shared by the SessionStart and Stop hooks. Plain Node, no dependencies:
// the early-exit path must stay well under a second.
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, relative, sep } from 'node:path';
import { isLocalUrl } from './local-url.mjs';

export { isLocalUrl };

export const MAX_BLOCKS = 2;
export const UI_EXT = new Set(['.tsx', '.jsx', '.vue', '.svelte', '.astro', '.html', '.css', '.scss', '.sass', '.less', '.mdx']);
const SKIP = /(^|\/)(node_modules|\.next|\.nuxt|\.svelte-kit|\.astro|dist|build|out|coverage|\.git|\.stretchproof)(\/|$)/;
const RANK = { error: 3, warn: 2, info: 1 };

// ---------- state ----------

export function stateFile(dataDir, sessionId) {
  return join(dataDir, 'sessions', `${String(sessionId).replace(/[^\w.-]/g, '_')}.json`);
}

export function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    return fallback;
  }
}

/** Guard state: readable by this user only (it holds page text snippets from the baseline). */
export function writeJson(path, value) {
  mkdirSync(join(path, '..'), { recursive: true, mode: 0o700 });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
}

/** Dev server URL this project is known to use: config first, then the last stretchproof run. */
export function knownUrl(projectDir) {
  const config = readJson(join(projectDir, 'stretchproof.config.json'), {});
  if (config.baseUrl) return config.baseUrl;
  const state = readJson(join(projectDir, '.stretchproof', 'state.json'), {});
  return state.baseUrl ?? null;
}

// ---------- files and routes ----------

/** UI source files modified after `since` (ms). Uses git when available, else a bounded walk. */
export function changedUiFiles(projectDir, since) {
  let candidates = [];
  try {
    const out = execFileSync('git', ['ls-files', '-m', '-o', '--exclude-standard'], { cwd: projectDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 });
    candidates = out.split('\n').filter(Boolean);
  } catch {
    const walk = (dir, depth) => {
      if (depth > 6 || candidates.length > 3000) return;
      for (const name of readdirSync(dir)) {
        const full = join(dir, name);
        const rel = relative(projectDir, full).split(sep).join('/');
        if (SKIP.test(rel) || name.startsWith('.')) continue;
        if (statSync(full).isDirectory()) walk(full, depth + 1);
        else candidates.push(rel);
      }
    };
    try {
      walk(projectDir, 0);
    } catch {
      return [];
    }
  }
  return candidates.filter((f) => {
    if (!UI_EXT.has(extname(f)) || SKIP.test(f)) return false;
    try {
      return statSync(join(projectDir, f)).mtimeMs > since;
    } catch {
      return false;
    }
  });
}

const isDynamic = (s) => /^\[.*\]$/.test(s);
const isGroup = (s) => /^\(.*\)$/.test(s);
function toRoute(segs) {
  const out = [];
  for (const s of segs) {
    if (!s || isGroup(s)) continue;
    if (isDynamic(s) || s.startsWith('@') || s.startsWith('_')) return null;
    out.push(s);
  }
  return `/${out.join('/')}`;
}

/** Same mapping as the CLI's file-routes: a page file to its static route, else null. */
export function fileToRoute(file) {
  const p = file.split(sep).join('/');
  let m = /^(?:src\/)?app\/(.*?)\/?page\.(tsx|jsx|ts|js|mdx)$/.exec(p) ?? /^(?:src\/)?app\/()page\.(tsx|jsx|ts|js|mdx)$/.exec(p);
  if (m) return toRoute(m[1].split('/'));
  m = /^src\/routes\/(.*?)\/?\+page\.svelte$/.exec(p) ?? /^src\/routes\/()\+page\.svelte$/.exec(p);
  if (m) return toRoute(m[1].split('/'));
  m = /^(?:src\/)?pages\/(.+)\.(tsx|jsx|ts|js|mdx|md|astro|svelte|vue|html)$/.exec(p);
  if (m) {
    const segs = m[1].split('/');
    if (segs[0] === 'api' || segs.some((s) => /^_(app|document|error)$/.test(s))) return null;
    if (segs.at(-1) === 'index') segs.pop();
    return toRoute(segs);
  }
  // Plain static sites: top-level HTML files.
  if (/^[^/]+\.html$/.test(p)) return p === 'index.html' ? '/' : `/${p}`;
  return null;
}

/**
 * First few routes to baseline ('/' first): the config's own routes, then the pages declared by the
 * project's file layout (top-level HTML files, then framework page folders).
 */
export function pageRoutes(projectDir, max = 4) {
  const found = new Set(['/']);
  const configured = readJson(join(projectDir, 'stretchproof.config.json'), {}).routes;
  if (Array.isArray(configured)) {
    for (const r of configured) if (found.size < max && typeof r === 'string' && r.startsWith('/')) found.add(r);
  }
  const walk = (dir, depth) => {
    if (depth > 6 || found.size >= max) return;
    let names = [];
    try {
      names = readdirSync(join(projectDir, dir)).sort();
    } catch {
      return;
    }
    for (const name of names) {
      if (found.size >= max || name.startsWith('.') || name === 'node_modules') continue;
      const rel = dir ? `${dir}/${name}` : name;
      let st;
      try {
        st = statSync(join(projectDir, rel));
      } catch {
        continue;
      }
      if (st.isDirectory()) walk(rel, depth + 1);
      else {
        const r = fileToRoute(rel);
        if (r) found.add(r);
      }
    }
  };
  let top = [];
  try {
    top = readdirSync(projectDir).filter((n) => n.endsWith('.html')).sort();
  } catch {
    // unreadable project dir: fall through to '/'
  }
  for (const name of top) {
    const r = found.size < max ? fileToRoute(name) : null;
    if (r) found.add(r);
  }
  for (const d of ['app', 'src/app', 'pages', 'src/pages', 'src/routes']) walk(d, 0);
  return [...found].slice(0, max);
}

/** Routes worth checking for a set of changed files: their own pages, else the session's known routes. */
export function routesFor(files, knownRoutes, max = 4) {
  const routes = new Set();
  let shared = false;
  for (const f of files) {
    const r = fileToRoute(f);
    if (r) routes.add(r);
    else shared = true;
  }
  if (shared || !routes.size) for (const r of ['/', ...knownRoutes]) routes.add(r);
  return [...routes].slice(0, max);
}

// ---------- decision ----------

const overlaps = (a, b) => a.some(([s1, e1]) => b.some(([s2, e2]) => s1 <= e2 && s2 <= e1));
export function sameIssue(a, b) {
  if (a.fingerprint === b.fingerprint) return true;
  if (a.rule !== b.rule || a.route !== b.route || !overlaps(a.ranges ?? [], b.ranges ?? [])) return false;
  if ((a.text ?? '').length >= 3 && a.text === b.text) return true;
  return Boolean(a.selector && a.selector === b.selector && a.text === b.text);
}

/**
 * New warn/error issues the turn introduced. Routes with a session baseline compare against it;
 * routes without one only count issues whose source hint points at a file edited this turn.
 */
export function newIssues(result, { baseline = {}, known = [], changed = [] }) {
  const changedSet = new Set(changed);
  return (result.issues ?? []).filter((i) => {
    if (RANK[i.severity] < RANK.warn) return false;
    if (known.some((k) => sameIssue(i, k))) return false;
    const base = baseline[i.route];
    if (base) return !base.some((b) => sameIssue(i, b));
    return (i.source ?? []).some((h) => h.file && changedSet.has(h.file));
  });
}

const rangeText = (ranges) => ranges.map(([a, b]) => (a === b ? `${a}` : `${a}–${b}`)).join(', ') + 'px';

/**
 * The guard scans few widths (quick preset): when the next checked width above a failing range is not
 * adjacent, say so, or an agent scopes its fix to the last failing width and leaves the gap broken.
 */
function gapText(issue, result) {
  const end = Math.max(...(issue.ranges ?? []).map(([, b]) => b));
  const widths = (result?.routes ?? []).find((r) => r.route === issue.route)?.widths ?? [];
  const next = [...widths].sort((a, b) => a - b).find((w) => w > end);
  return next && next > end + 1 ? ` (passes from ${next}px; widths in between were not checked)` : '';
}

export function blockReason(issues, result) {
  const lines = issues.slice(0, 8).map((i) => {
    const src = (i.source ?? []).find((h) => h.file);
    return `- ${i.severity} ${i.rule} on ${i.route} at ${rangeText(i.ranges)}${gapText(i, result)}${i.breakpoint ? ` (${i.breakpoint})` : ''}: ${i.message} [${i.selector}]${src ? ` — likely ${src.file}${src.line ? `:${src.line}` : ''}` : ''} (id ${i.fingerprint})`;
  });
  const more = issues.length > 8 ? `\n…and ${issues.length - 8} more.` : '';
  return `stretchproof: your edits introduced ${issues.length} responsive layout issue${issues.length === 1 ? '' : 's'}:\n${lines.join('\n')}${more}\nFix them at the source (no overflow-x: hidden on html/body). If one is intentional, run \`npx stretchproof accept <id> --from .stretchproof/guard/result.json --reason "…"\`.`;
}

/**
 * Is the dev server up? Redirects are not followed, so a redirect can never make the guard
 * contact another host; any non-5xx answer (including a 3xx) means the server is running.
 */
export async function probe(url) {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500), redirect: 'manual' });
    return res.status < 500;
  } catch {
    return false;
  }
}

export const SCAN_TIMEOUT = 75_000;

/**
 * Why a scan gave no result, in one line the user can act on.
 * cli: what resolveCli returned; r: the spawnSync result.
 */
export function scanFailure(cli, r) {
  if (r.error?.code === 'ETIMEDOUT') return `the scan took longer than ${SCAN_TIMEOUT / 1000} s.`;
  const lines = String(r.stderr ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const own = lines.find((l) => l.startsWith('stretchproof:'));
  if (own) return own.replace(/^stretchproof:\s*/, '').slice(0, 300);
  // The guard runs npx with --no-install, which fails when the CLI is not installed: it never downloads it.
  if (cli.via === 'npx-cache') return 'the stretchproof CLI is not installed in this project. Run: npm install --save-dev stretchproof';
  if (r.error) return `the stretchproof CLI could not start (${r.error.code ?? r.error.message}).`;
  if (lines.length) return lines[0].slice(0, 300);
  return r.status === 0 ? 'the scan printed no readable result.' : `the scan exited with code ${r.status}.`;
}

export const toRef = (i) => ({ fingerprint: i.fingerprint, rule: i.rule, route: i.route, text: i.text, ranges: i.ranges, severity: i.severity, selector: i.selector });

/**
 * Stop hook. Returns the JSON to print (or null for silence) and the new state.
 * deps: { now, projectDir, state, scan(url, routes) => result|{ error }|null, reachable(url) => bool, known, allowRemote?, scanHint? }
 */
export async function onStop(input, deps) {
  const hint = deps.scanHint ?? 'the stretchproof scan skill';
  // Without SessionStart state, only look at edits from the last 10 minutes.
  const state = { blocks: 0, startedAt: deps.now - 10 * 60 * 1000, lastCheckAt: null, baseline: {}, routes: [], ...deps.state };
  const since = state.lastCheckAt ?? state.startedAt;
  if (state.blocks >= MAX_BLOCKS) {
    if (state.capNoted) return { output: null, state };
    return {
      output: { systemMessage: `stretchproof guard: stopped re-checking after ${MAX_BLOCKS} blocks this session. Run ${hint} to see what remains.` },
      state: { ...state, capNoted: true },
    };
  }
  const changed = deps.changed ?? changedUiFiles(deps.projectDir, since);
  if (!changed.length) return { output: null, state };
  const url = knownUrl(deps.projectDir);
  if (!url) {
    if (state.hinted) return { output: null, state };
    return {
      output: { systemMessage: `stretchproof guard is idle: run ${hint} once (or set baseUrl in stretchproof.config.json) so it knows your dev server.` },
      state: { ...state, hinted: true },
    };
  }
  if (!isLocalUrl(url) && !deps.allowRemote) {
    if (state.remoteNoted) return { output: null, state };
    return {
      output: { systemMessage: `stretchproof guard skipped ${url}: it only checks local dev servers. Set STRETCHPROOF_GUARD_ALLOW_REMOTE=1 in your environment to allow it.` },
      state: { ...state, remoteNoted: true },
    };
  }
  if (!(await deps.reachable(url))) return { output: null, state };
  const routes = routesFor(changed, state.routes);
  const result = await deps.scan(url, routes);
  // The scan could not run (no browser, no CLI, a timeout). The edits stay unchecked, so the next turn
  // checks them again; say why once, or the guard is silently off.
  if (result?.error) {
    if (state.scanNoted) return { output: null, state };
    return {
      output: { systemMessage: `stretchproof guard could not check your pages, so it did not block: ${result.error}` },
      state: { ...state, scanNoted: true },
    };
  }
  const checked = { ...state, lastCheckAt: deps.now };
  if (!result) return { output: null, state: checked };
  const fresh = newIssues(result, { baseline: state.baseline, known: deps.known ?? [], changed });
  if (!fresh.length) return { output: null, state: checked };
  return { output: { decision: 'block', reason: blockReason(fresh, result) }, state: { ...checked, blocks: state.blocks + 1 } };
}

/** SessionStart hook: remember when the session began and capture a quick baseline. */
export async function onSessionStart(deps) {
  const state = { blocks: 0, startedAt: deps.now, lastCheckAt: null, baseline: {}, routes: [] };
  const url = knownUrl(deps.projectDir);
  if (!url || (!isLocalUrl(url) && !deps.allowRemote) || !(await deps.reachable(url))) return state;
  const routes = deps.routes ?? ['/'];
  const result = await deps.scan(url, routes);
  if (!result || result.error) return state;
  const baseline = {};
  for (const r of result.routes ?? []) if (!r.error) baseline[r.route] = [];
  for (const i of result.issues ?? []) if (baseline[i.route]) baseline[i.route].push(toRef(i));
  return { ...state, baseline, routes: Object.keys(baseline) };
}

export function readKnown(projectDir) {
  const refs = (f) => readJson(join(projectDir, f), { entries: [] }).entries ?? [];
  return [...refs('stretchproof.baseline.json'), ...refs('stretchproof.accepted.json')];
}
