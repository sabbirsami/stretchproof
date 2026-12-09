import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadConfigReport } from '../config/load.ts';
import { ChromiumLaunchError, launchChromium, sandboxBlock } from '../sweep/launch.ts';
import { isLocalUrl } from '../../plugin/scripts/local-url.mjs';

export interface DoctorCheck {
  name: string;
  status: 'ok' | 'warn' | 'fail';
  detail: string;
  fix?: string;
}

export interface DoctorOptions {
  project: string;
  url?: string;
  version: string;
  /** Refuse a non-local URL and never contact a non-local address, as `scan --local-only` does. */
  localOnly?: boolean;
  /** Test seam. */
  fetchImpl?: typeof fetch;
}

const MAX_REDIRECTS = 5;

/**
 * The `server` check. Redirects are followed by hand, one hop at a time: from a local address only to
 * other local addresses, from any other address only within the same origin. Doctor never contacts
 * a host the user did not name, and never reaches the local network from a remote redirect.
 */
export async function checkServer(
  target: string,
  { localOnly = false, fetchImpl = fetch, label = target }: { localOnly?: boolean; fetchImpl?: typeof fetch; label?: string } = {},
): Promise<DoctorCheck> {
  let url: URL;
  try {
    url = new URL(target);
  } catch {
    return { name: 'server', status: 'fail', detail: `${target} is not a URL`, fix: 'Use a full URL such as http://localhost:3000.' };
  }
  const local = isLocalUrl(url.href);
  if (localOnly && !local) {
    return { name: 'server', status: 'fail', detail: `${target} is not a local address (--local-only); nothing was requested`, fix: 'Use localhost, *.localhost, a loopback or a private network address.' };
  }
  const note = local ? '' : ' (not local: the guard and --local-only scans skip it)';
  const start = url;
  const hops: string[] = [];
  // Cookies set along the way, per host, sent back on later hops as a browser would. Some servers set a
  // cookie and redirect to the same address (WordPress Playground's auto-login, consent and session
  // handshakes); without the cookie that looks like a loop, though the browser that scans gets through.
  const jar = new Map<string, Map<string, string>>();
  // The address being requested: the caller's label until a redirect moves it.
  const here = () => (hops.length ? url.href : label);
  for (let i = 0; ; i++) {
    let res: Response;
    try {
      const cookies = jar.get(url.host);
      const headers = cookies?.size ? { cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join('; ') } : undefined;
      res = await fetchImpl(url, { signal: AbortSignal.timeout(3000), redirect: 'manual', headers });
    } catch {
      const where = hops.length ? `${label} redirects to ${url.href}, which` : label;
      return { name: 'server', status: 'warn', detail: `${where} is not reachable`, fix: 'Start your dev server, then scan.' };
    }
    for (const line of res.headers.getSetCookie?.() ?? []) {
      const pair = line.split(';', 1)[0];
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const cookies = jar.get(url.host) ?? new Map<string, string>();
      cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
      jar.set(url.host, cookies);
    }
    const location = res.headers.get('location');
    if (res.status < 300 || res.status >= 400 || !location) {
      const via = hops.length ? ` after ${hops.length} redirect${hops.length === 1 ? '' : 's'} (${[label === target ? start.href : label, ...hops].join(' → ')})` : '';
      return { name: 'server', status: res.status < 500 ? 'ok' : 'warn', detail: `${label} answered ${res.status}${via}${note}` };
    }
    let next: URL;
    try {
      next = new URL(location, url);
    } catch {
      return { name: 'server', status: 'warn', detail: `${here()} redirects to an invalid location (${location})` };
    }
    hops.push(next.href);
    // From a local address, follow only local hops; from any other address, only same-origin hops.
    if (local && !isLocalUrl(next.href)) {
      // A local server sending the browser elsewhere: scans with --local-only and the guard block this hop.
      return {
        name: 'server',
        status: localOnly ? 'fail' : 'warn',
        detail: `${here()} redirects to ${next.href}, which is not local; not followed`,
        fix: 'Scan the final local address directly (set baseUrl to it). Scans with --local-only, and the guard, block this redirect.',
      };
    }
    if (!local && next.origin !== start.origin) {
      return { name: 'server', status: 'warn', detail: `${here()} redirects to another host (${next.href}); not followed`, fix: 'Point doctor and scan at the final address.' };
    }
    if (i + 1 >= MAX_REDIRECTS) return { name: 'server', status: 'warn', detail: `${label} redirected more than ${MAX_REDIRECTS} times`, fix: 'Check the server for a redirect loop.' };
    url = next;
  }
}

/** Environment checks behind `stretchproof doctor`. A `fail` means scans cannot work as configured. */
export async function runDoctor({ project, url, version, localOnly = false, fetchImpl }: DoctorOptions): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = [];
  const major = Number(process.versions.node.split('.')[0]);
  checks.push(
    major >= 20
      ? { name: 'node', status: 'ok', detail: `Node ${process.versions.node}` }
      : { name: 'node', status: 'fail', detail: `Node ${process.versions.node}`, fix: 'Install Node 20 or newer (22+ recommended).' },
  );
  checks.push({ name: 'stretchproof', status: 'ok', detail: version });

  // Inside a sandbox that blocks the browser (Codex on macOS), a launch attempt only adds a confusing error.
  if (process.env.CODEX_SANDBOX === 'seatbelt') {
    checks.push({ name: 'chromium', status: 'warn', detail: 'not checked inside the Codex sandbox (the browser cannot start here)', fix: 'Run stretchproof outside the sandbox.' });
  } else try {
    const browser = await launchChromium();
    checks.push({ name: 'chromium', status: 'ok', detail: `Chromium ${browser.version()}` });
    await browser.close();
  } catch (err) {
    const message = (err as Error).message;
    const missing = /not installed/.test(message) && err instanceof ChromiumLaunchError;
    checks.push({
      name: 'chromium',
      status: 'fail',
      detail: missing ? 'Playwright Chromium is not installed' : message.split('\n')[0],
      fix: missing ? 'npx playwright install chromium' : 'Run outside any coding-agent sandbox; on Linux, install system libraries with: npx playwright install --with-deps chromium',
    });
  }

  const cfg = loadConfigReport(project);
  if (!cfg.found) checks.push({ name: 'config', status: 'ok', detail: 'no stretchproof.config.json (defaults apply)' });
  else if (cfg.errors.length) checks.push({ name: 'config', status: 'fail', detail: cfg.errors.join('; '), fix: 'See https://github.com/sabbirsami/stretchproof/blob/main/docs/CONFIGURATION.md' });
  else if (cfg.unknown.length) checks.push({ name: 'config', status: 'warn', detail: `unknown key(s): ${cfg.unknown.join(', ')}`, fix: 'Check for typos; see https://github.com/sabbirsami/stretchproof/blob/main/docs/CONFIGURATION.md' });
  else checks.push({ name: 'config', status: 'ok', detail: 'valid' });

  let lastUrl: string | undefined;
  try {
    lastUrl = JSON.parse(readFileSync(join(project, '.stretchproof', 'state.json'), 'utf8')).baseUrl;
  } catch {
    lastUrl = undefined;
  }
  const target = url ?? cfg.config.baseUrl ?? lastUrl;
  if (!target) {
    checks.push({ name: 'server', status: 'warn', detail: 'no URL known', fix: 'Pass a URL (stretchproof doctor http://localhost:3000) or set baseUrl in stretchproof.config.json.' });
  } else {
    // A URL the caller typed is not repeated back: Gemini CLI refuses a later command that contains a URL
    // seen in earlier output, which would block the first scan after `doctor <url>`.
    const label = url ? 'the URL you passed' : target;
    const blocked = sandboxBlock(process.env, label);
    const server = await checkServer(target, { localOnly, fetchImpl, label });
    // From inside the sandbox an unanswered probe says nothing about the server: never suggest starting one.
    checks.push(
      blocked && server.status !== 'ok'
        ? { name: 'server', status: 'warn', detail: `${label} cannot be checked from inside the sandbox; it may well be running`, fix: 'Do not start another dev server. Run stretchproof outside the sandbox.' }
        : server,
    );
    if (blocked) checks.push({ name: 'sandbox', status: 'fail', detail: blocked });
  }

  try {
    // Check without creating anything: the state dir if it exists, else the project dir that would hold it.
    const stateDir = join(project, '.stretchproof');
    accessSync(existsSync(stateDir) ? stateDir : project, constants.W_OK);
    checks.push({ name: 'state-dir', status: 'ok', detail: '.stretchproof/ is writable' });
  } catch {
    checks.push({ name: 'state-dir', status: 'fail', detail: '.stretchproof/ is not writable', fix: 'Run from a writable project directory or pass --project.' });
  }

  for (const file of ['stretchproof.baseline.json', 'stretchproof.accepted.json']) {
    if (!existsSync(join(project, file))) continue;
    try {
      const entries = JSON.parse(readFileSync(join(project, file), 'utf8')).entries;
      checks.push(
        Array.isArray(entries)
          ? { name: file, status: 'ok', detail: `${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}` }
          : { name: file, status: 'fail', detail: 'missing "entries" array', fix: `Regenerate it (stretchproof ${file.includes('baseline') ? 'baseline' : 'accept'}).` },
      );
    } catch (err) {
      checks.push({ name: file, status: 'fail', detail: `not valid JSON (${(err as Error).message})` });
    }
  }
  return checks;
}

export function renderDoctor(checks: DoctorCheck[]): string {
  const icon = { ok: '✓', warn: '!', fail: '✖' };
  return checks.map((c) => `${icon[c.status]} ${c.name}: ${c.detail}${c.fix ? `\n    → ${c.fix}` : ''}`).join('\n');
}
