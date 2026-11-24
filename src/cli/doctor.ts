import { accessSync, constants, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { loadConfigReport } from '../config/load.ts';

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
}

/** Environment checks behind `stretchproof doctor`. A `fail` means scans cannot work as configured. */
export async function runDoctor({ project, url, version }: DoctorOptions): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = [];
  const major = Number(process.versions.node.split('.')[0]);
  checks.push(
    major >= 20
      ? { name: 'node', status: 'ok', detail: `Node ${process.versions.node}` }
      : { name: 'node', status: 'fail', detail: `Node ${process.versions.node}`, fix: 'Install Node 20 or newer (22+ recommended).' },
  );
  checks.push({ name: 'stretchproof', status: 'ok', detail: version });

  try {
    const browser = await chromium.launch();
    checks.push({ name: 'chromium', status: 'ok', detail: `Chromium ${browser.version()}` });
    await browser.close();
  } catch (err) {
    const message = (err as Error).message;
    const missing = /Executable doesn't exist/.test(message);
    checks.push({
      name: 'chromium',
      status: 'fail',
      detail: missing ? 'Playwright Chromium is not installed' : message.split('\n')[0],
      fix: missing ? 'npx playwright install chromium' : 'On Linux, install system libraries with: npx playwright install --with-deps chromium',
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
    try {
      const res = await fetch(target, { signal: AbortSignal.timeout(3000) });
      checks.push({ name: 'server', status: res.status < 500 ? 'ok' : 'warn', detail: `${target} answered ${res.status}` });
    } catch {
      checks.push({ name: 'server', status: 'warn', detail: `${target} is not reachable`, fix: 'Start your dev server, then scan.' });
    }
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
