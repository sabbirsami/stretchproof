#!/usr/bin/env node
// Release check: build, pack, and prove the tarball works the way users will install it.
//   1. the tarball ships exactly the runtime files (CLI, detector, portable skills) and nothing else;
//   2. a fresh project: npm install, --version, doctor, a real scan, setup, the installed skill scripts;
//   3. an existing project with other agents' config: setup merges and --remove restores it;
//   4. a global install: the bin works and the skill resolver finds it on PATH.
// Needs network for `npm install` (Playwright) and a Playwright Chromium. Usage: npm run check:package
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const win = process.platform === 'win32';
const npm = win ? 'npm.cmd' : 'npm';
const npx = win ? 'npx.cmd' : 'npx';
const work = mkdtempSync(join(tmpdir(), 'sp-package-'));
let failures = 0;

function check(ok, label, detail = '') {
  console.log(`${ok ? '✓' : '✖'} ${label}${!ok && detail ? `\n    ${String(detail).trim().split('\n').slice(-6).join('\n    ')}` : ''}`);
  if (!ok) failures++;
  return ok;
}
function sh(cmd, args, cwd, env = {}) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, STRETCHPROOF_BIN: '', ...env }, shell: win && /\.cmd$/.test(cmd) });
  return { status: r.status, out: `${r.stdout ?? ''}${r.stderr ?? ''}`, stdout: r.stdout ?? '' };
}
// Async variant: a scan must not block the event loop that serves its test page.
function shAsync(cmd, args, cwd) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, { cwd, env: { ...process.env, STRETCHPROOF_BIN: '' }, shell: win && /\.cmd$/.test(cmd) });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('close', (status) => resolve({ status, stdout, out: stdout + stderr }));
  });
}

// ---------- 1. tarball contents ----------
console.log(`stretchproof ${pkg.version}: packaging in ${work}`);
let r = sh(npm, ['run', 'build'], root);
if (!check(r.status === 0, 'build', r.out)) process.exit(1);
r = sh(npm, ['pack', '--json', '--pack-destination', work], root);
if (!check(r.status === 0, 'npm pack', r.out)) process.exit(1);
const [packed] = JSON.parse(r.stdout.slice(r.stdout.indexOf('[')));
const tarball = join(work, packed.filename);
const files = packed.files.map((f) => f.path);
const required = [
  'package.json', 'README.md', 'LICENSE', 'CHANGELOG.md', 'dist/cli.js', 'dist/detector.js',
  'skills/stretchproof-scan/SKILL.md', 'skills/stretchproof-scan/scripts/sp.mjs',
  'skills/stretchproof-fix/SKILL.md', 'skills/stretchproof-fix/references/fix-patterns.md',
  ...['sp', 'guard', 'guard-lib', 'guard-agents', 'local-url'].map((s) => `skills/stretchproof-fix/scripts/${s}.mjs`),
];
const missing = required.filter((f) => !files.includes(f));
check(!missing.length, 'tarball has every runtime file', `missing: ${missing.join(', ')}`);
const stray = files.filter((f) => /^(src|test|bench|plugin|docs|scripts|examples|\.stretchproof|\.agents|\.claude|\.github)\//.test(f));
check(!stray.length, 'tarball has no source, tests, docs or repo config', `unexpected: ${stray.join(', ')}`);
check(packed.unpackedSize < 1_000_000, `unpacked size ${(packed.unpackedSize / 1024).toFixed(0)} kB < 1 MB`);

// A test page with a real overflow, served from this process.
const page = readFileSync(join(root, 'test/fixtures/overflow-heading.html'));
const server = createServer((_req, res) => {
  res.writeHead(200, { 'content-type': 'text/html' });
  res.end(page);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const url = `http://127.0.0.1:${server.address().port}`;

const installInto = (dir) => sh(npm, ['install', '--no-audit', '--no-fund', '--save-dev', tarball], dir);

// ---------- 2. fresh project ----------
const fresh = join(work, 'fresh');
mkdirSync(fresh);
sh(npm, ['init', '-y'], fresh);
r = installInto(fresh);
if (check(r.status === 0, 'fresh project: npm install <tarball>', r.out)) {
  // The project may resolve a newer Playwright than this repo's lockfile, so install its Chromium the
  // way the docs tell users to (a no-op when that revision is already present).
  r = sh(npx, ['--no-install', 'playwright', 'install', 'chromium', '--only-shell'], fresh);
  check(r.status === 0, 'fresh project: npx playwright install chromium', r.out);
  r = sh(npx, ['--no-install', 'stretchproof', '--version'], fresh);
  check(r.stdout.trim() === pkg.version, `fresh project: npx stretchproof --version = ${pkg.version}`, r.out);
  r = sh(npx, ['--no-install', 'stretchproof', 'doctor', url, '--format', 'json'], fresh);
  check(r.status === 0 && JSON.parse(r.stdout).every((c) => c.status !== 'fail'), 'fresh project: doctor passes', r.out);
  r = await shAsync(npx, ['--no-install', 'stretchproof', 'scan', url, '--routes', '/', '--preset', 'quick', '--format', 'json', '--no-screenshots'], fresh);
  let issues = [];
  try {
    issues = JSON.parse(r.stdout).issues;
  } catch {
    issues = [];
  }
  check(r.status === 1 && issues.some((i) => i.rule === 'page-overflow'), 'fresh project: scan finds the planted overflow (exit 1)', r.out);
  r = sh(npx, ['--no-install', 'stretchproof', 'setup', 'cursor'], fresh);
  check(r.status === 0 && existsSync(join(fresh, '.cursor/hooks.json')), 'fresh project: setup cursor', r.out);
  r = sh(process.execPath, [join(fresh, '.agents/skills/stretchproof-fix/scripts/sp.mjs'), '--which'], fresh, { CLAUDE_PROJECT_DIR: fresh });
  check(/^project \S+ \S+ compatible/.test(r.stdout), 'fresh project: installed skill resolves the project CLI', r.out);
  r = sh(process.execPath, [join(fresh, '.agents/skills/stretchproof-fix/scripts/sp.mjs'), '--version'], fresh, { CLAUDE_PROJECT_DIR: fresh });
  check(r.stdout.trim() === pkg.version, 'fresh project: skill script runs the CLI', r.out);
}

// ---------- 3. existing project ----------
const existing = join(work, 'existing');
cpSync(join(root, 'test/fixtures/project-next/app'), join(existing, 'app'), { recursive: true });
cpSync(join(root, 'test/fixtures/project-next/components'), join(existing, 'components'), { recursive: true });
writeFileSync(join(existing, 'package.json'), JSON.stringify({ name: 'existing-app', private: true, scripts: { dev: 'next dev', test: 'vitest' } }, null, 2));
const theirs = {
  '.cursor/hooks.json': { version: 1, hooks: { stop: [{ command: './audit.sh' }], afterFileEdit: [{ command: './fmt.sh' }] } },
  '.gemini/settings.json': { theme: 'GitHub', hooks: { AfterAgent: [{ hooks: [{ name: 'lint', type: 'command', command: 'npm run lint' }] }] } },
  '.github/hooks/team.json': { version: 1, hooks: { sessionStart: [{ type: 'command', bash: 'echo hi' }] } },
  '.agents/skills/team-skill/SKILL.md': '---\nname: team-skill\ndescription: Team conventions\n---\n',
};
for (const [p, v] of Object.entries(theirs)) {
  mkdirSync(join(existing, p, '..'), { recursive: true });
  writeFileSync(join(existing, p), typeof v === 'string' ? v : JSON.stringify(v, null, 2));
}
const snapshot = () => Object.fromEntries(Object.keys(theirs).map((p) => [p, readFileSync(join(existing, p), 'utf8')]));
const before = snapshot();
r = installInto(existing);
if (check(r.status === 0, 'existing project: npm install <tarball>', r.out)) {
  for (const agent of ['cursor', 'copilot', 'gemini', 'opencode']) {
    r = sh(npx, ['--no-install', 'stretchproof', 'setup', agent], existing);
    check(r.status === 0, `existing project: setup ${agent}`, r.out);
  }
  // Re-running setup is the documented update path: it must refresh in place, never duplicate hooks.
  for (const agent of ['cursor', 'copilot', 'gemini', 'opencode']) {
    r = sh(npx, ['--no-install', 'stretchproof', 'setup', agent], existing);
    check(r.status === 0, `existing project: setup ${agent} again (update)`, r.out);
  }
  const cursor = JSON.parse(readFileSync(join(existing, '.cursor/hooks.json'), 'utf8'));
  check(cursor.hooks.stop[0].command === './audit.sh' && cursor.hooks.stop.length === 2 && cursor.hooks.afterFileEdit.length === 1 && cursor.hooks.sessionStart.length === 1, 'existing project: Cursor hooks merged once, theirs kept');
  const gemini = JSON.parse(readFileSync(join(existing, '.gemini/settings.json'), 'utf8'));
  check(gemini.theme === 'GitHub' && gemini.hooks.AfterAgent.length === 2, 'existing project: Gemini settings merged once, theirs kept');
  check(readdirSync(join(existing, '.agents/skills')).sort().join() === 'stretchproof-fix,stretchproof-scan,team-skill', 'existing project: other skills kept');
  r = sh(npx, ['--no-install', 'stretchproof', 'doctor', url, '--format', 'json'], existing);
  check(r.status === 0, 'existing project: doctor passes', r.out);
  for (const agent of ['cursor', 'copilot', 'gemini', 'opencode']) sh(npx, ['--no-install', 'stretchproof', 'setup', agent, '--remove'], existing);
  const after = snapshot();
  check(Object.keys(theirs).every((p) => JSON.stringify(after[p]) === JSON.stringify(before[p]) || (p.endsWith('.json') && JSON.stringify(JSON.parse(after[p])) === JSON.stringify(JSON.parse(before[p])))), 'existing project: --remove restores every pre-existing config');
  check(!existsSync(join(existing, '.agents/skills/stretchproof-fix')) && !existsSync(join(existing, '.opencode')), 'existing project: --remove deletes only what setup added');
}

// ---------- 4. global install ----------
const prefix = join(work, 'global');
r = sh(npm, ['install', '-g', '--no-audit', '--no-fund', '--prefix', prefix, tarball], work);
if (check(r.status === 0, 'global install into a temporary prefix', r.out)) {
  const binDir = win ? prefix : join(prefix, 'bin');
  const bin = join(binDir, win ? 'stretchproof.cmd' : 'stretchproof');
  r = sh(bin, ['--version'], work);
  check(r.stdout.trim() === pkg.version, `global: stretchproof --version = ${pkg.version}`, r.out);
  const empty = mkdtempSync(join(work, 'empty-'));
  r = sh(process.execPath, [join(root, 'plugin/scripts/sp.mjs'), '--which'], empty, { PATH: `${binDir}${delimiter}${process.env.PATH}`, CLAUDE_PROJECT_DIR: empty });
  check(/^path \S+ \S+ compatible/.test(r.stdout), 'global: the skill resolver finds the global install on PATH', r.out);
}

server.close();
if (failures) {
  console.error(`\n${failures} check(s) failed; work dir kept at ${work}`);
  process.exit(1);
}
rmSync(work, { recursive: true, force: true });
console.log('\n✓ package OK');
