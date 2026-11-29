import { copyFileSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Browser } from 'playwright';
import { accept, type AcceptedRef, baselineFrom, readRefs, readResult, writeRefs } from '../baseline/files.ts';
import { listCheckpoints, restoreCheckpoint, saveCheckpoint } from '../baseline/checkpoint.ts';
import { diffResults, failing } from '../baseline/diff.ts';
import { type IssueRef, sameIssue, toRef } from '../baseline/match.ts';
import { ALL_RULES, loadConfig, loadConfigReport } from '../config/load.ts';
import { renderDoctor, runDoctor } from './doctor.ts';
import { renderSetup, setup, SETUP_AGENTS, type Agent } from './setup.ts';
// Plain ESM shared with the plugin guard, so both apply the same rule.
import { isLocalUrl } from '../../plugin/scripts/local-url.mjs';
// Also plain ESM: the OpenCode checkpoint gate applies the same "edited without a checkpoint" rule.
import { audit, readSession, SESSION_FILE, unprotectedLines } from '../../plugin/scripts/fix-session.mjs';
import { enrich } from '../locate/enrich.ts';
import { renderAgent } from '../report/agent.ts';
import { rangeText } from '../report/group.ts';
import { renderHtml } from '../report/html.ts';
import { renderMarkdown } from '../report/markdown.ts';
import { renderTerminal } from '../report/terminal.ts';
import { crawl, mergeRoutes } from '../routes/crawl.ts';
import { fileRoutes } from '../routes/file-routes.ts';
import { DEFAULT_SCAN, scan } from '../sweep/runner.ts';
import { ChromiumLaunchError, launchChromium, sandboxBlock } from '../sweep/launch.ts';
import { PRESETS, type Preset } from '../sweep/widths.ts';
import type { Issue, RuleId, ScanResult, Severity } from '../types.ts';

declare const __SP_VERSION__: string;
const VERSION = typeof __SP_VERSION__ === 'string' ? __SP_VERSION__ : '0.0.0-dev';

export interface Io {
  out(s: string): void;
  err(s: string): void;
  cwd: string;
}

const defaultIo: Io = {
  out: (s) => process.stdout.write(`${s}\n`),
  err: (s) => process.stderr.write(`${s}\n`),
  cwd: process.cwd(),
};

export const BASELINE_FILE = 'stretchproof.baseline.json';
export const ACCEPTED_FILE = 'stretchproof.accepted.json';
const FORMATS = ['terminal', 'agent', 'json', 'md', 'html'] as const;
type Format = (typeof FORMATS)[number];
const SEVERITIES: Array<Severity | 'none'> = ['error', 'warn', 'info', 'none'];

const HELP = `stretchproof ${VERSION}: sweep a site across viewport widths and report responsive layout failures

Usage
  stretchproof scan [url]                  scan routes at every width (url defaults to config or last run)
  stretchproof routes [url]                list the routes a scan would cover (--local-only)
  stretchproof doctor [url]                check Node, Chromium, config, server and state (--format json, --local-only)
  stretchproof setup <agent>               install skills and hooks for cursor, copilot, gemini, opencode or
                                           generic (.agents/skills); claude and codex print plugin commands.
                                           --user, --no-guard, --remove, --dry-run, --force
  stretchproof diff <before.json> <after.json>
  stretchproof baseline [result.json]      accept current issues as the CI baseline (${BASELINE_FILE})
  stretchproof accept <id...> --reason ""   record issues left for a human (${ACCEPTED_FILE})
  stretchproof checkpoint start | save <id> <files...> | restore <id> | status | list | clear   [--project <dir>]
                                           start begins a fix session (saves .stretchproof/before.json);
                                           status and clear report files edited without a checkpoint

Scan options
  --routes /,/about       routes to scan (default: config, else discovered, max 10)
  --max-routes <n>        cap for discovered routes (default 10)
  --preset <p>            quick | standard | deep (default standard)
  --min <px> --max <px>   width range (default 320-1920)
  --touch <px>            touch/mobile emulation below this width (default 1024)
  --format <f>            terminal | agent | json | md | html (default terminal)
  --out <dir>             also write result.json, report.md, report.html and screenshots there
  --fail-on <s>           error | warn | info | none (default error)
  --min-severity <s>      lowest severity to print (default warn)
  --only <id>             re-check one issue from the last result (exit 0 when fixed, 3 when fixed
                          but a file was edited during the fix session without a checkpoint)
  --from <result.json>    result file for --only (default .stretchproof/last/result.json)
  --rules a,b             only these rules
  --ignore <selectors>    comma-separated selectors never reported
  --storage-state <file>  Playwright storage state for logged-in pages
  --reload                reload the page at every width
  --settle <ms>           extra wait after each resize (default 60)
  --concurrency <n>       routes scanned in parallel (default 3)
  --project <dir>         project root for config and source hints (default cwd)
  --no-screenshots        skip annotated screenshots
  --no-save               do not write .stretchproof/last or state (used by the guard)
  --local-only            refuse non-local URLs and block every non-local request, redirects included
`;

function list(v: string | undefined): string[] | undefined {
  return v ? v.split(',').map((s) => s.trim()).filter(Boolean) : undefined;
}

function num(v: string | undefined, name: string): number | undefined {
  if (v === undefined) return undefined;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw new UsageError(`--${name} must be a number`);
  return n;
}

class UsageError extends Error {}

/**
 * Commands take at most one URL. A second positional is a mistake (often `--routes / /about`
 * with a space), and ignoring it would silently scan less than asked.
 */
function oneUrl(positionals: string[], values: { routes?: string }): string | undefined {
  const extra = positionals[1];
  if (extra === undefined) return positionals[0];
  const hint = extra.startsWith('/') && values.routes !== undefined
    ? ` (routes are one comma-separated value: --routes ${[values.routes, ...positionals.slice(1)].join(',')})`
    : /^https?:/.test(extra) ? ' (pass one URL; use --routes for more pages on the same site)' : '';
  throw new UsageError(`unexpected argument "${extra}"${hint}`);
}

/** Run an operation whose errors are expected outcomes (a bad path, a missing checkpoint): report them in one line. */
function expected<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    throw new UsageError((err as Error).message);
  }
}

/** Read a result file, turning every way it can be unreadable into a one-line error. */
function loadResult(path: string, missing = ''): ScanResult {
  if (!existsSync(path)) throw new UsageError(`${path} not found${missing}`);
  try {
    return readResult(path);
  } catch (err) {
    if (err instanceof SyntaxError) throw new UsageError(`${path} is not valid JSON (${err.message})`);
    const e = err as NodeJS.ErrnoException;
    throw new UsageError(e.code ? `cannot read ${path} (${e.code})` : e.message);
  }
}

/** Read the baseline or accepted list, with the same one-line errors. */
function loadRefs<T extends IssueRef>(path: string): T[] {
  try {
    return readRefs<T>(path);
  } catch (err) {
    const e = err as NodeJS.ErrnoException;
    throw new UsageError(err instanceof SyntaxError ? `${path} is not valid JSON (${e.message}); fix it or regenerate it` : `cannot read ${path} (${e.code ?? e.message})`);
  }
}

function projectConfig(project: string) {
  try {
    return loadConfig(project);
  } catch (err) {
    throw new UsageError((err as Error).message);
  }
}

function stateDir(project: string) {
  return join(project, '.stretchproof');
}

function readState(project: string): { baseUrl?: string; routes?: string[] } {
  const p = join(stateDir(project), 'state.json');
  try {
    return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : {};
  } catch {
    return {};
  }
}

function writeState(project: string, patch: Record<string, unknown>) {
  const dir = stateDir(project);
  mkdirSync(dir, { recursive: true });
  const p = join(dir, 'state.json');
  writeFileSync(p, `${JSON.stringify({ ...readState(project), ...patch }, null, 2)}\n`);
  const gi = join(dir, '.gitignore');
  if (!existsSync(gi)) writeFileSync(gi, '*\n');
}

async function launch(url?: string): Promise<Browser> {
  const blocked = url ? sandboxBlock(process.env, url) : null;
  if (blocked) throw new UsageError(blocked);
  try {
    return await launchChromium();
  } catch (err) {
    if (err instanceof ChromiumLaunchError) throw new UsageError(err.message);
    throw err;
  }
}

async function discoverRoutes(browser: Browser, baseUrl: string, project: string, max: number, localOnly = false): Promise<string[]> {
  const fromFiles = fileRoutes(project);
  const crawled = await crawl(browser, baseUrl, max, undefined, localOnly).catch(() => [] as string[]);
  return mergeRoutes([['/'], fromFiles, crawled], max);
}

function render(result: ScanResult, format: Format, min: Severity, screenshotDir?: string): string {
  switch (format) {
    case 'json':
      return JSON.stringify(result, null, 2);
    case 'agent':
      return renderAgent(result, { min });
    case 'md':
      return renderMarkdown(result, { min });
    case 'html':
      return renderHtml(result, { min, screenshotDir });
    default:
      return renderTerminal(result, { min });
  }
}

function writeOutputs(dir: string, result: ScanResult, min: Severity, screenshotDir: string) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'result.json'), `${JSON.stringify(result, null, 2)}\n`);
  writeFileSync(join(dir, 'report.md'), renderMarkdown(result, { min }));
  writeFileSync(join(dir, 'report.html'), renderHtml(result, { min, screenshotDir }));
}

/** Widths of an issue's route that straddle each failing range, for a targeted re-check. */
function recheckWidths(issue: Issue, routeWidths: number[]): number[] {
  const sorted = [...routeWidths].sort((a, b) => a - b);
  const out = new Set(issue.widths);
  for (const [start, end] of issue.ranges) {
    const before = [...sorted].reverse().find((w) => w < start);
    const after = sorted.find((w) => w > end);
    if (before) out.add(before);
    if (after) out.add(after);
  }
  return [...out].sort((a, b) => a - b);
}

async function cmdScan(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      routes: { type: 'string' },
      'max-routes': { type: 'string' },
      preset: { type: 'string' },
      min: { type: 'string' },
      max: { type: 'string' },
      touch: { type: 'string' },
      format: { type: 'string' },
      out: { type: 'string' },
      'fail-on': { type: 'string' },
      'min-severity': { type: 'string' },
      only: { type: 'string' },
      from: { type: 'string' },
      rules: { type: 'string' },
      ignore: { type: 'string' },
      'storage-state': { type: 'string' },
      reload: { type: 'boolean' },
      settle: { type: 'string' },
      concurrency: { type: 'string' },
      project: { type: 'string' },
      'no-screenshots': { type: 'boolean' },
      'no-save': { type: 'boolean' },
      'local-only': { type: 'boolean' },
    },
  });
  const project = resolve(io.cwd, values.project ?? '.');
  const config = projectConfig(project);
  const state = readState(project);
  const unknownKeys = loadConfigReport(project).unknown;
  if (unknownKeys.length && (values.format ?? 'terminal') === 'terminal') io.err(`stretchproof: ignoring unknown config key(s): ${unknownKeys.join(', ')}`);
  const baseUrl = oneUrl(positionals, values) ?? config.baseUrl ?? state.baseUrl;
  if (!baseUrl) throw new UsageError('no URL: pass one (stretchproof scan http://localhost:3000) or set baseUrl in stretchproof.config.json');
  try {
    new URL(baseUrl);
  } catch {
    throw new UsageError(`not a URL: ${baseUrl}`);
  }
  const localOnly = Boolean(values['local-only']);
  if (localOnly && !isLocalUrl(baseUrl)) throw new UsageError(`--local-only: ${baseUrl} is not a local address (localhost, *.localhost, loopback or a private network IP)`);
  const format = (values.format ?? 'terminal') as Format;
  if (!FORMATS.includes(format)) throw new UsageError(`--format must be one of ${FORMATS.join(', ')}`);
  const preset = (values.preset ?? config.preset ?? 'standard') as Preset;
  if (!PRESETS.includes(preset)) throw new UsageError(`--preset must be one of ${PRESETS.join(', ')}`);
  const failOn = (values['fail-on'] ?? config.failOn ?? 'error') as Severity | 'none';
  if (!SEVERITIES.includes(failOn)) throw new UsageError('--fail-on must be error, warn, info or none');
  const minSeverity = (values['min-severity'] ?? 'warn') as Severity;
  if (!SEVERITIES.includes(minSeverity) || (minSeverity as string) === 'none') throw new UsageError('--min-severity must be error, warn or info');
  const disabled = new Set(config.disableRules ?? []);
  let rules = (list(values.rules) as RuleId[] | undefined) ?? (disabled.size ? ALL_RULES.filter((r) => !disabled.has(r)) : undefined);
  if (rules?.some((r) => !ALL_RULES.includes(r))) throw new UsageError(`unknown rule; rules are ${ALL_RULES.join(', ')}`);
  const maxRoutes = num(values['max-routes'], 'max-routes') ?? config.maxRoutes ?? 10;

  // Targeted re-check of a single issue from a previous result.
  let only: { issue: Issue; widths: number[]; from: string; fromMtimeMs: number } | undefined;
  if (values.only) {
    const from = resolve(io.cwd, values.from ?? join(stateDir(project), 'last', 'result.json'));
    const prev = loadResult(from, '; --only needs a previous result (run stretchproof scan first)');
    const issue = prev.issues.find((i) => i.fingerprint === values.only || i.fingerprint.startsWith(values.only!));
    if (!issue) throw new UsageError(`no issue ${values.only} in ${from}`);
    const routeWidths = prev.routes.find((r) => r.route === issue.route)?.widths ?? issue.widths;
    only = { issue, widths: recheckWidths(issue, routeWidths), from, fromMtimeMs: statSync(from).mtimeMs };
    rules = [issue.rule];
  }

  const browser = await launch(baseUrl);
  const outDir = join(stateDir(project), 'last');
  const screenshotDir = join(outDir, 'screenshots');
  try {
    let routes = list(values.routes) ?? config.routes;
    if (only) routes = [only.issue.route];
    // Re-scans of the same site reuse the last route list, so a final sweep covers what the first one did.
    const last = readState(project) as { baseUrl?: string; routes?: string[] };
    if (!routes?.length && last.baseUrl === baseUrl && last.routes?.length) {
      routes = last.routes;
      if (format === 'terminal') io.err(`reusing the last run's ${routes.length} routes (pass --routes or delete .stretchproof/state.json to rediscover)`);
    }
    if (!routes?.length) routes = await discoverRoutes(browser, baseUrl, project, maxRoutes, localOnly);
    const quiet = format !== 'terminal' || Boolean(only);
    if (!quiet) io.err(`scanning ${routes.length} route${routes.length === 1 ? '' : 's'} of ${baseUrl} (${preset})…`);
    if (!only && !values['no-save']) rmSync(screenshotDir, { recursive: true, force: true });
    const raw = await scan({
      ...DEFAULT_SCAN,
      baseUrl,
      routes,
      browser,
      preset,
      minWidth: num(values.min, 'min') ?? config.minWidth ?? DEFAULT_SCAN.minWidth,
      maxWidth: num(values.max, 'max') ?? config.maxWidth ?? DEFAULT_SCAN.maxWidth,
      touchThreshold: num(values.touch, 'touch') ?? config.touchThreshold ?? DEFAULT_SCAN.touchThreshold,
      settleMs: num(values.settle, 'settle') ?? config.settleMs ?? DEFAULT_SCAN.settleMs,
      concurrency: num(values.concurrency, 'concurrency') ?? config.concurrency ?? DEFAULT_SCAN.concurrency,
      reload: Boolean(values.reload),
      localOnly,
      ...(rules ? { rules } : {}),
      ignore: [...(config.ignore ?? []), ...(list(values.ignore) ?? [])],
      ...(only ? { widths: only.widths } : {}),
      ...(values['storage-state'] ?? config.storageState
        ? { storageState: resolve(project, (values['storage-state'] ?? config.storageState)!) }
        : {}),
      ...(values['no-screenshots'] || values['no-save'] || only ? {} : { screenshots: { dir: screenshotDir, max: 20 } }),
      onRoute: (route, issues) => {
        if (quiet) return;
        const n = issues.filter((i) => i.severity !== 'info').length;
        io.err(`  ${route.error ? '✖' : '✓'} ${route.route} ${route.error ? route.error : `${route.widths.length} widths, ${n} issue${n === 1 ? '' : 's'}`} (${(route.durationMs / 1000).toFixed(1)}s)`);
      },
    });
    const enriched = enrich(raw, project);
    const baselineRefs = loadRefs(join(project, BASELINE_FILE));
    const acceptedRefs = loadRefs<AcceptedRef>(join(project, ACCEPTED_FILE));
    const known = [...baselineRefs, ...acceptedRefs];
    const result: ScanResult = {
      ...enriched,
      issues: enriched.issues.map((i) => {
        const ref = toRef(i);
        if (acceptedRefs.some((a) => sameIssue(ref, a))) return { ...i, known: 'accepted' as const };
        if (baselineRefs.some((b) => sameIssue(ref, b))) return { ...i, known: 'baseline' as const };
        return i;
      }),
    };
    const save = !values['no-save'];
    // --only checks one route: keep the saved route list (when it belongs to this URL), so a later full
    // re-scan still covers every route.
    const keepRoutes = only && last.baseUrl === baseUrl;
    if (save) writeState(project, keepRoutes ? { baseUrl, lastScanAt: result.startedAt } : { baseUrl, routes: only ? undefined : routes, lastScanAt: result.startedAt });

    if (only) {
      // A route that no longer loads (a broken edit, a stopped server) has no issues to find: never call that fixed.
      const failed = result.routes.find((r) => r.error);
      if (failed) {
        if (format === 'json') io.out(JSON.stringify({ id: only.issue.fingerprint, fixed: false, error: failed.error, issue: null }, null, 2));
        io.err(`stretchproof: could not load ${failed.route} to re-check ${only.issue.fingerprint}: ${failed.error}`);
        return 2;
      }
      const ref = toRef(only.issue);
      const still = result.issues.find((i) => sameIssue(ref, toRef(i)));
      // Was every file edited since the fix session started (or since the --from result was written)
      // checkpointed first? In a fix session this is part of the verdict; outside one it is a note.
      const session = readSession(project);
      const { unprotected } = audit(project, session ? session.startedAtMs : only.fromMtimeMs);
      if (format === 'json') io.out(JSON.stringify({ id: only.issue.fingerprint, fixed: !still, issue: still ?? null, unprotected }, null, 2));
      else if (still) io.out(`STILL FAILING ${still.rule} id=${only.issue.fingerprint} at ${rangeText(still.ranges)}: ${still.message}`);
      else io.out(`FIXED ${only.issue.rule} id=${only.issue.fingerprint} (checked ${only.widths.length} widths on ${only.issue.route})`);
      if (unprotected.length && session) {
        if (format !== 'json') for (const line of unprotectedLines(unprotected)) io.out(line);
        if (!still) return 3;
      } else if (unprotected.length) {
        io.err(`stretchproof: note: no checkpoint covers ${unprotected.map((u) => u.file).join(', ')}, changed since ${relative(project, only.from) || only.from} was written`);
      }
      return still ? 1 : 0;
    }

    if (save) writeOutputs(outDir, result, minSeverity, screenshotDir);
    if (values.out) {
      const dir = resolve(io.cwd, values.out);
      writeOutputs(dir, result, minSeverity, screenshotDir);
      if (existsSync(screenshotDir)) {
        mkdirSync(join(dir, 'screenshots'), { recursive: true });
        for (const i of result.issues) {
          if (i.screenshot && existsSync(join(screenshotDir, i.screenshot))) {
            writeFileSync(join(dir, 'screenshots', i.screenshot), readFileSync(join(screenshotDir, i.screenshot)));
          }
        }
      }
    }
    io.out(render(result, format, minSeverity, screenshotDir));

    const fails = failing(result, failOn, known);
    const routeErrors = result.routes.filter((r) => r.error).length;
    if (format === 'terminal' && known.length && fails.length) io.err(`${fails.length} issue(s) not in the baseline or accepted list`);
    if (routeErrors === result.routes.length) return 2;
    return fails.length ? 1 : 0;
  } finally {
    await browser.close();
  }
}

async function cmdDoctor(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { project: { type: 'string' }, format: { type: 'string' }, 'local-only': { type: 'boolean' } } });
  const checks = await runDoctor({ project: resolve(io.cwd, values.project ?? '.'), url: oneUrl(positionals, {}), version: VERSION, localOnly: Boolean(values['local-only']) });
  io.out(values.format === 'json' ? JSON.stringify(checks, null, 2) : renderDoctor(checks));
  return checks.some((c) => c.status === 'fail') ? 1 : 0;
}

function cmdSetup(args: string[], io: Io): number {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      project: { type: 'string' },
      user: { type: 'boolean' },
      'no-guard': { type: 'boolean' },
      remove: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      force: { type: 'boolean' },
    },
  });
  const agent = positionals[0] as Agent | undefined;
  if (!agent || !SETUP_AGENTS.includes(agent)) throw new UsageError(`usage: stretchproof setup <${SETUP_AGENTS.join('|')}> [--user] [--no-guard] [--remove] [--dry-run] [--force]`);
  const project = resolve(io.cwd, values.project ?? '.');
  let result;
  try {
    result = setup({ project, agent, user: values.user, guard: !values['no-guard'], remove: values.remove, dryRun: values['dry-run'], force: values.force });
  } catch (err) {
    throw new UsageError((err as Error).message);
  }
  if (values['dry-run']) io.out('dry run: nothing was written');
  io.out(renderSetup(result, project));
  return 0;
}

async function cmdRoutes(args: string[], io: Io): Promise<number> {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { 'max-routes': { type: 'string' }, project: { type: 'string' }, 'local-only': { type: 'boolean' } } });
  const project = resolve(io.cwd, values.project ?? '.');
  const config = projectConfig(project);
  const baseUrl = oneUrl(positionals, {}) ?? config.baseUrl ?? readState(project).baseUrl;
  if (!baseUrl) throw new UsageError('no URL given');
  const localOnly = Boolean(values['local-only']);
  if (localOnly && !isLocalUrl(baseUrl)) throw new UsageError(`--local-only: ${baseUrl} is not a local address (localhost, *.localhost, loopback or a private network IP)`);
  if (config.routes?.length) {
    io.out(config.routes.join('\n'));
    return 0;
  }
  const browser = await launch(baseUrl);
  try {
    io.out((await discoverRoutes(browser, baseUrl, project, num(values['max-routes'], 'max-routes') ?? config.maxRoutes ?? 10, localOnly)).join('\n'));
    return 0;
  } finally {
    await browser.close();
  }
}

function cmdDiff(args: string[], io: Io): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { format: { type: 'string' }, 'min-severity': { type: 'string' } } });
  if (positionals.length !== 2) throw new UsageError('usage: stretchproof diff <before.json> <after.json>');
  const [a, b] = positionals.map((p) => loadResult(resolve(io.cwd, p)));
  const d = diffResults(a, b, (values['min-severity'] ?? 'warn') as Severity);
  if (values.format === 'json') {
    const brief = (i: Issue) => ({ id: i.fingerprint, rule: i.rule, severity: i.severity, route: i.route, ranges: i.ranges, selector: i.selector, message: i.message });
    io.out(JSON.stringify({ fixed: d.fixed.map(brief), new: d.new.map(brief), unchanged: d.unchanged.length, broken: d.broken }, null, 2));
  } else {
    io.out(`fixed ${d.fixed.length} · new ${d.new.length} · unchanged ${d.unchanged.length}${d.broken.length ? ` · broken routes ${d.broken.length}` : ''}`);
    for (const b of d.broken) io.out(`  BROKEN ${b.route}: ${b.error}`);
    for (const i of d.fixed) io.out(`  FIXED ${i.rule} ${i.route} ${rangeText(i.ranges)} ${i.selector} id=${i.fingerprint}`);
    for (const i of d.new) io.out(`  NEW   ${i.severity} ${i.rule} ${i.route} ${rangeText(i.ranges)} ${i.selector} id=${i.fingerprint}: ${i.message}`);
    for (const i of d.unchanged) io.out(`  SAME  ${i.severity} ${i.rule} ${i.route} ${rangeText(i.ranges)} ${i.selector} id=${i.fingerprint}`);
  }
  return d.new.length || d.broken.length ? 1 : 0;
}

function cmdBaseline(args: string[], io: Io): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { out: { type: 'string' }, project: { type: 'string' } } });
  const project = resolve(io.cwd, values.project ?? '.');
  const from = resolve(io.cwd, positionals[0] ?? join(stateDir(project), 'last', 'result.json'));
  const entries = baselineFrom(loadResult(from, '; run stretchproof scan first'));
  const out = resolve(io.cwd, values.out ?? join(project, BASELINE_FILE));
  writeRefs(out, entries);
  io.out(`baseline: ${entries.length} issue(s) written to ${out}`);
  return 0;
}

function cmdAccept(args: string[], io: Io): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { reason: { type: 'string' }, from: { type: 'string' }, project: { type: 'string' } } });
  if (!positionals.length) throw new UsageError('usage: stretchproof accept <id...> --reason "why"');
  if (!values.reason) throw new UsageError('--reason is required so the next person knows why');
  const project = resolve(io.cwd, values.project ?? '.');
  const from = resolve(io.cwd, values.from ?? join(stateDir(project), 'last', 'result.json'));
  const result = loadResult(from, '; run stretchproof scan first');
  const picked = positionals.map((id) => {
    const i = result.issues.find((x) => x.fingerprint === id || x.fingerprint.startsWith(id));
    if (!i) throw new UsageError(`no issue ${id} in ${relative(project, from) || from}`);
    return i;
  });
  const path = join(project, ACCEPTED_FILE);
  writeRefs(path, accept(loadRefs<AcceptedRef>(path), picked, values.reason));
  io.out(`accepted ${picked.length} issue(s) in ${path}`);
  return 0;
}

function cmdCheckpoint(args: string[], io: Io): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { project: { type: 'string' }, from: { type: 'string' } } });
  const [sub, id, ...files] = positionals;
  const project = resolve(io.cwd, values.project ?? '.');
  const sessionPath = join(stateDir(project), SESSION_FILE);
  if (sub === 'start') {
    // Begin a fix: keep the issues as they are now, and from here on every edited file needs a checkpoint saved first.
    const from = resolve(io.cwd, values.from ?? join(stateDir(project), 'last', 'result.json'));
    const before = join(stateDir(project), 'before.json');
    const result = loadResult(from, '; run stretchproof scan first');
    mkdirSync(stateDir(project), { recursive: true });
    if (!existsSync(join(stateDir(project), '.gitignore'))) writeFileSync(join(stateDir(project), '.gitignore'), '*\n');
    if (resolve(from) !== resolve(before)) copyFileSync(from, before);
    writeFileSync(sessionPath, `${JSON.stringify({ startedAt: new Date().toISOString(), before: '.stretchproof/before.json' }, null, 2)}\n`);
    io.out(`fix session started: ${result.issues.length} issue(s) kept in .stretchproof/before.json. Save a checkpoint before every edit: stretchproof checkpoint save <id> <files...>`);
    return 0;
  }
  if (sub === 'status') {
    const session = readSession(project);
    if (!session) {
      io.out('no fix session (start one with: stretchproof checkpoint start)');
      return 0;
    }
    const lines = sessionReport(project, session);
    io.out(lines.text);
    return lines.unprotected ? 3 : 0;
  }
  if (sub === 'save') {
    if (!id || !files.length) throw new UsageError('usage: stretchproof checkpoint save <id> <files...>');
    const m = expected(() => saveCheckpoint(project, id, files.map((f) => resolve(io.cwd, f))));
    io.out(`checkpoint ${id}: saved ${m.files.length} file(s)`);
    return 0;
  }
  if (sub === 'restore') {
    if (!id) throw new UsageError('usage: stretchproof checkpoint restore <id>');
    const m = expected(() => restoreCheckpoint(project, id));
    io.out(`checkpoint ${id}: restored ${m.files.map((f) => f.path).join(', ')}`);
    return 0;
  }
  if (sub === 'clear') {
    // The fix skill's last step: report how the session went before its checkpoints are gone.
    const session = readSession(project);
    if (session) io.out(sessionReport(project, session).text);
    rmSync(join(project, '.stretchproof', 'checkpoints'), { recursive: true, force: true });
    rmSync(sessionPath, { force: true });
    io.out(session ? 'checkpoints cleared; fix session ended' : 'checkpoints cleared');
    return 0;
  }
  if (sub === 'list') {
    io.out(listCheckpoints(project).join('\n'));
    return 0;
  }
  throw new UsageError('usage: stretchproof checkpoint start|save|restore|status|list|clear [--project <dir>]');
}

function sessionReport(project: string, session: { startedAt: string; startedAtMs: number }): { text: string; unprotected: number } {
  const a = audit(project, session.startedAtMs);
  const lines = [`fix session since ${session.startedAt}: ${a.checkpoints} checkpoint(s), ${a.changed.length} source file(s) changed`];
  if (a.unprotected.length) lines.push(...unprotectedLines(a.unprotected));
  else if (a.changed.length) lines.push('every changed file was checkpointed before it was edited');
  return { text: lines.join('\n'), unprotected: a.unprotected.length };
}

export async function run(argv: string[], io: Io = defaultIo): Promise<number> {
  const [cmd, ...rest] = argv;
  try {
    switch (cmd) {
      case 'scan':
        return await cmdScan(rest, io);
      case 'routes':
        return await cmdRoutes(rest, io);
      case 'doctor':
        return await cmdDoctor(rest, io);
      case 'setup':
        return cmdSetup(rest, io);
      case 'diff':
        return cmdDiff(rest, io);
      case 'baseline':
        return cmdBaseline(rest, io);
      case 'accept':
        return cmdAccept(rest, io);
      case 'checkpoint':
        return cmdCheckpoint(rest, io);
      case '-v':
      case '--version':
        io.out(VERSION);
        return 0;
      case undefined:
      case '-h':
      case '--help':
      case 'help':
        io.out(HELP);
        return 0;
      default:
        if (cmd.startsWith('http')) return await cmdScan(argv, io);
        throw new UsageError(`unknown command "${cmd}"\n\n${HELP}`);
    }
  } catch (err) {
    if (err instanceof UsageError || (err as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')) {
      io.err(`stretchproof: ${(err as Error).message}`);
      return 2;
    }
    // Unexpected: one line by default, the stack trace on request (for bug reports).
    io.err(`stretchproof: ${process.env.STRETCHPROOF_DEBUG ? ((err as Error).stack ?? err) : ((err as Error).message ?? err)}`);
    if (!process.env.STRETCHPROOF_DEBUG) io.err('stretchproof: run again with STRETCHPROOF_DEBUG=1 for the stack trace, and include it in a bug report');
    return 2;
  }
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();

if (isMain) {
  run(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
