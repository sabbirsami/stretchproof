---
title: Stretchproof multi-agent open-source release - Plan
type: feat
date: 2026-11-23
extends: docs/plans/2026-11-23-001-feat-stretchproof-v1-plan.md
---

# Multi-Agent Open-Source Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make stretchproof installable and usable from Claude Code, Codex, Cursor, GitHub Copilot, Gemini CLI, OpenCode and any Agent Skills client through one shared CLI engine, and prepare the repository (docs, CI, release, security) for a public open-source release. Nothing is published or pushed by this plan.

**Architecture:** The Playwright CLI stays the only engine. Everything agent-facing is a thin layer over it: one canonical pair of skills (`plugin/skills/{scan,fix}`), generated into portable `skills/stretchproof-{scan,fix}` for every Agent Skills client; one dependency-free CLI resolver (`sp.mjs`); one guard script with per-agent input/output adapters; native manifests only where a platform documents them. A new `stretchproof setup <agent>` command installs skills and hooks into a project so nobody edits config files by hand.

**Tech Stack:** TypeScript on Node 20+, Playwright Chromium, esbuild, Vitest; plain-Node `.mjs` for plugin/skill scripts; GitHub Actions.

## Global Constraints

- Runtime dependencies stay at `playwright` only (v1 plan, CONTRIBUTING "Ground rules"). Dev-only additions need a reason in the task.
- `plugin/scripts/*.mjs` and every script copied into skills stay dependency-free plain Node; the guard's early exit stays under 1 s (AGENTS.md).
- `src/browser/` imports nothing outside `src/browser` and `src/shared` (AGENTS.md).
- Every rule change needs fixtures; `npm run bench` stays ≥ 90 % recall, 0 control findings. This plan changes no rules; run the bench at the end anyway.
- Run `npm run typecheck && npm test` before every commit.
- Safe mechanical fixes may be automated; design-changing fixes are proposed, never applied (R17). No change here may weaken that.
- No compatibility claim without a test that exercised it; untested paths are labelled "documented, untested".
- Do not publish to npm, create a GitHub release, or push. Adding the `origin` remote locally is allowed; pushing needs the owner's approval.
- License stays MIT. Existing history is preserved; no squashing, no `git init`.
- Do not commit the owner's uncommitted `.gitignore` edit unless they say so.

---

## Audit summary (2026-11-23)

| Area | Finding | Task |
|---|---|---|
| Git | 15 commits on `main`, clean apart from the owner's `.gitignore` edit. `origin` not configured; `github.com/sabbirsami/stretchproof` exists and has no refs. `gh` not installed. | 14 |
| Health | `typecheck` clean, 122/122 tests pass, both Claude manifests pass `claude plugin validate`. | — |
| Package | Tarball = `dist/cli.js`, `dist/detector.js`, README, LICENSE, package.json (36.8 kB). Global install from the tarball runs. Skills and plugin are not in the package. | 6, 8 |
| Resolver | `sp.mjs` ignores a global install on PATH; uses `shell: true` on Windows with agent-supplied args; no version check. Plan KTD15 says `stretchproof@1`, code says `^0.1`. | 3 |
| Guard | Uses `npx --no-install stretchproof`, which does not match the `stretchproof@^0.1` spec the skills download, so it probably finds nothing unless the CLI is a project dependency. Will request any URL in a committed config (incl. remote hosts). Falls back to a shared `/tmp/stretchproof-guard` dir. Claude-only input/output. | 3, 4 |
| Checkpoint | Save rejects `..` lexically but follows symlinks; restore trusts paths from `manifest.json`; directories are not rejected; `checkpoint` ignores `--project`. | 1 |
| Config | `loadConfig` does no validation; wrong types fail late or silently. No `doctor` for missing Chromium/config/server. | 2 |
| Skills | Use `${CLAUDE_PLUGIN_ROOT}` (Claude-only), generic names `scan`/`fix`, Claude slash-command wording. | 5 |
| Agents | Only Claude Code. Codex, Cursor, Copilot, Gemini, OpenCode have documented skill/plugin/hook formats (research below). | 4–7, 9 |
| Docs | README, rules, CI guide, CONTRIBUTING exist and are accurate. Missing: install/usage/config/architecture/agents/CLI ref/troubleshooting/security docs, CHANGELOG, SECURITY, CODE_OF_CONDUCT, SUPPORT, templates. | 11–13 |
| Infra | One CI workflow (ubuntu, Node 22). No release workflow, Dependabot, CodeQL, package check, Windows/macOS runs, npm audit. | 10 |

## Platform research (official docs, fetched 2026-11-23)

| Platform | Skills (Agent Skills `SKILL.md`) | Packaging | Hooks that can make the agent continue |
|---|---|---|---|
| Claude Code | `.claude/skills`, plugins | `.claude-plugin/plugin.json` + `marketplace.json` (existing) | `Stop` → `{"decision":"block","reason"}` (existing) |
| Codex CLI | `.agents/skills` up to repo root, `~/.agents/skills`; plugin `skills/` | Portable root `plugin.json` (`$schema` agent-plugins.org 1.0.0) or `.codex-plugin/plugin.json`; marketplace `.agents/plugins/marketplace.json`; `codex plugin marketplace add owner/repo`, `codex plugin add <plugin>@<marketplace>`, `codex plugin remove` | Plugin `hooks/hooks.json`, Claude-compatible shape; sets `PLUGIN_ROOT` and `CLAUDE_PLUGIN_ROOT`; `Stop` block = continuation prompt; hooks must be trusted via `/hooks` |
| Cursor | `.agents/skills`, `.cursor/skills`, also `.claude/skills` | `.cursor-plugin/plugin.json` or portable `plugin.json` (skills/MCP only); marketplace needs review | `.cursor/hooks.json` `{"version":1,"hooks":{"stop":[{"command","timeout","loop_limit"}]}}`; output `{"followup_message"}` |
| GitHub Copilot | `.github/skills`, `.agents/skills`, `.claude/skills`; `~/.copilot/skills`, `~/.agents/skills` | CLI reads portable `plugin.json`, `.claude-plugin/plugin.json`; `copilot plugin install OWNER/REPO:PATH` | `.github/hooks/*.json` `{"version":1,"hooks":{"agentStop":[{"type":"command","bash","powershell","timeoutSec"}]}}`; output `{"decision":"block","reason"}`; VS Code hooks are preview |
| Gemini CLI | `.gemini/skills` or `.agents/skills` | `gemini-extension.json` at repo root (not used: see KTD27) | `.gemini/settings.json` `hooks.AfterAgent`, nested Claude-like shape, `timeout` in ms; output `{"decision":"block","reason"}`. Consumer users moved to Antigravity CLI on 2026-06-18 |
| OpenCode | `.opencode/skills`, `.agents/skills`, `.claude/skills` (V1 and V2) | npm/JS plugins; V2 API differs from V1 | JS plugin only; re-prompting from `session.idle` is undocumented |

Sources: developers.openai.com/plugins/build/plugins, learn.chatgpt.com/docs/{plugins,hooks,build-skills}, agentskills.io/specification, cursor.com/docs/{context/skills,agent/hooks,reference/plugins}, docs.github.com/en/copilot/reference/{hooks-reference,copilot-cli-reference/cli-plugin-reference}, code.visualstudio.com/docs/copilot/customization/agent-skills, geminicli.com/docs/{cli/skills,hooks/reference,extensions/reference}, opencode.ai/docs/{skills,plugins}.

## Key Technical Decisions (continuing the v1 numbering)

- **KTD22. One plugin directory, several manifests.** `plugin/` keeps `.claude-plugin/plugin.json` (Claude) and gains a portable `plugin.json` (Codex, Copilot CLI, VS Code, Cursor read it). Skills, hooks and scripts are shared. No `.codex-plugin/` and no `.cursor-plugin/` (Cursor's plugin hooks use a different schema and cannot be tested here; Cursor gets skills + project hooks through `setup`).
  - **Amended 2026-11-29 (live check).** Codex CLI 0.172.0 prefers a root Agent Plugins `plugin.json` over every other manifest but loads no hooks from it, so the Codex guard never ran. `plugin/` now has `.codex-plugin/plugin.json` (with `skills`, `hooks`, `interface`) and no root `plugin.json`; Copilot CLI 1.0.117 installs from `.claude-plugin/plugin.json`. `test/manifests.test.ts` keeps the root manifest out and `test/agents-live.test.ts` runs the real Codex hooks.
- **KTD23. Canonical skills live in `plugin/skills/`; portable copies are generated.** `scripts/sync-skills.mjs` writes `skills/stretchproof-{scan,fix}/` (names prefixed so they do not collide in a shared `.agents/skills`), copies the dependency-free scripts into each skill's `scripts/`, and `--check` fails CI when anything is stale. Skill bodies call `node scripts/sp.mjs` relative to the skill directory (Agent Skills spec), never `${CLAUDE_PLUGIN_ROOT}`. Plugin skill names stay `scan`/`fix`, so `/stretchproof:scan` and `/stretchproof:fix` do not change.
- **KTD24. Resolver order: `STRETCHPROOF_BIN` → nearest `node_modules/stretchproof` walking up → `stretchproof` on `PATH` → `npx stretchproof@^0.1`.** Local results run `dist/cli.js` with `process.execPath` (no shell on any platform). The Windows npx fallback runs npm's `npx-cli.js` next to `node.exe`; `shell: true` remains only when that file is missing, and then refuses arguments containing cmd metacharacters. A found CLI outside `CLI_RANGE` is reported (skills) or skipped (hooks). Supersedes KTD15's `@1`.
- **KTD25. One guard, agent adapters.** `guard.mjs <mode> --agent claude|codex|cursor|copilot|gemini`. Input normalisation (session id, project dir) and output shape (`decision/reason`, `followup_message`) live in `guard-agents.mjs`. Platforms whose session-start hooks are synchronous use `--detach`: the hook records the start time and spawns the baseline scan as a detached process.
- **KTD26. The guard only scans local servers.** Loopback, `*.localhost`, and RFC 1918 hosts. Anything else needs `STRETCHPROOF_GUARD_ALLOW_REMOTE=1` in the environment (not in config, which a repository controls). Session state falls back to a per-user `0700` temp directory.
- **KTD27. Gemini CLI gets skills + a settings hook, not an extension.** An extension must sit at the repository root (`gemini-extension.json`, root `skills/`, root `hooks/`); duplicating the plugin there for a CLI that Google has moved consumer users off is not worth the maintenance. `gemini skills install` and `.agents/skills` cover skills.
- **KTD28. OpenCode gets skills only.** Its hook path is a JS plugin with an API that changed between V1 and V2 and no documented continue-the-agent call. Documented as a limitation and roadmap item.
- **KTD29. `stretchproof setup <agent>` is the install path for agents without a plugin path.** It copies the packaged skills into `.agents/skills/` (or `~/.agents/skills` with `--user`), merges hook entries into the agent's project config, identifies its own entries by the guard script path, never rewrites unrelated entries, refuses to touch unparsable files, and supports `--dry-run` and `--remove`.
- **KTD30. `stretchproof doctor` checks the environment.** Node version, CLI version, Chromium launch, config validity, server reachability, writable state directory, baseline/accepted files. Exit 1 on a failure. `loadConfig` validates types and rejects bad configs with every problem listed.
- **KTD31. Versions are one number.** `package.json` is the source; `scripts/check-versions.mjs` fails when either plugin manifest, the generated skills' metadata, `CLI_RANGE`, or `CHANGELOG.md` disagree. A release tag must equal `v<version>`.
- **KTD32. Release publishes nothing by default.** `release.yml` runs on `v*` tags: verify, test, pack, create a draft GitHub release with the CHANGELOG section and tarball. The npm publish job runs only when the repository variable `NPM_PUBLISH` is `true`, inside a protected `npm` environment, using npm trusted publishing with provenance.
- **KTD33. Node floor stays `>=20`.** Node 20 is past end of life, but nothing requires 22. CI tests 20, 22, 24 on Linux and 22 on macOS and Windows; the docs recommend 22+. Raising the floor is a semver-minor change for later.
- **KTD34. Checkpoints are checked by the tools, not only asked for by the skill (added 2026-11-29).** A live OpenCode run with a weak model skipped the checkpoint step and restarted the dev server. `stretchproof checkpoint start` opens a fix session; from then on `scan --only` exits 3 and `checkpoint status|clear` print `UNPROTECTED <file>` for every source file changed without a checkpoint saved during the session and before the edit (the rule lives in `plugin/scripts/fix-session.mjs`, shared with the gate). A CLI cannot stop an agent's own file tools before they write, so where a platform lets a plugin refuse a tool call, a gate does: OpenCode's `tool.execute.before` (from `@opencode-ai/plugin` 1.19.3 types, refusal confirmed against OpenCode 1.19.3) refuses edits to uncheckpointed files and dev-server stop/start commands while the known local server answers, only while the fix skill is in use. Claude Code, Codex, Cursor, Copilot and Gemini CLI have pre-tool hooks too; a gate there is future work, and until then the CLI audit is what catches a skipped checkpoint on those agents.

## File structure

```text
plugin/
  .claude-plugin/plugin.json      (existing, version-checked)
  plugin.json                     NEW portable manifest (Codex/Copilot/Cursor/VS Code)
  hooks/hooks.json                (existing; also read by Codex)
  scripts/sp.mjs                  REWRITTEN resolver (KTD24)
  scripts/guard.mjs               REWRITTEN entry with --agent, --detach, baseline mode
  scripts/guard-lib.mjs           + isLocalUrl, agent-neutral messages
  scripts/guard-agents.mjs        NEW input/output adapters
  skills/scan/SKILL.md            neutral wording, relative script path
  skills/scan/scripts/sp.mjs      GENERATED copy
  skills/fix/SKILL.md             neutral wording, relative script path
  skills/fix/scripts/*.mjs        GENERATED copies (sp, guard, guard-lib, guard-agents)
skills/                           GENERATED portable skills, shipped in the npm package
  stretchproof-scan/{SKILL.md,scripts/sp.mjs}
  stretchproof-fix/{SKILL.md,references/fix-patterns.md,scripts/*.mjs}
.agents/plugins/marketplace.json  NEW Codex marketplace
src/cli/setup.ts                  NEW `setup` command
src/cli/doctor.ts                 NEW `doctor` command
src/config/load.ts                + validateConfig
src/baseline/checkpoint.ts        hardened
scripts/sync-skills.mjs           NEW generator / --check
scripts/check-versions.mjs        NEW
scripts/check-package.mjs         NEW clean-install verification
test/{checkpoint,doctor,config,sp,guard-agents,skills,setup,manifests}.test.ts  NEW
test/helpers/skill-spec.ts        NEW Agent Skills validator
.github/workflows/{ci,release,codeql}.yml, dependabot.yml, ISSUE_TEMPLATE/*, PULL_REQUEST_TEMPLATE.md
docs/{INSTALLATION,USAGE,CONFIGURATION,ARCHITECTURE,AI-AGENTS,CLI-REFERENCE,TROUBLESHOOTING,SECURITY,CI,CONTRIBUTING}.md
CHANGELOG.md, SECURITY.md, CODE_OF_CONDUCT.md, SUPPORT.md, README.md (rewritten, content preserved)
```

`docs/ci.md` → `docs/CI.md` and `CONTRIBUTING.md` → `docs/CONTRIBUTING.md` via `git mv` (GitHub still detects `docs/CONTRIBUTING.md`); every link updated.

---

## Phase 1: Core hardening

### Task 1: Checkpoint and rollback hardening

**Files:**
- Modify: `src/baseline/checkpoint.ts`
- Modify: `src/cli/index.ts` (`cmdCheckpoint`)
- Test: `test/checkpoint.test.ts`

**Interfaces:**
- Produces: `insideProject(root: string, file: string): string` (project-relative path, throws), `saveCheckpoint(root, id, files)`, `restoreCheckpoint(root, id)`, `listCheckpoints(root)` (signatures unchanged).

- [ ] **Step 1: Write failing tests**

```ts
// test/checkpoint.test.ts
import { describe, expect, test } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { insideProject, restoreCheckpoint, saveCheckpoint } from '../src/baseline/checkpoint.ts';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';

const proj = () => {
  const dir = mkdtempSync(join(tmpdir(), 'sp-cp-'));
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src/a.css'), 'a{}');
  return dir;
};

describe('checkpoint', () => {
  test('restores edited files byte for byte and deletes files that did not exist', () => {
    const dir = proj();
    saveCheckpoint(dir, 'fix-1', ['src/a.css', 'src/new.css']);
    writeFileSync(join(dir, 'src/a.css'), 'a{color:red}');
    writeFileSync(join(dir, 'src/new.css'), 'b{}');
    restoreCheckpoint(dir, 'fix-1');
    expect(readFileSync(join(dir, 'src/a.css'), 'utf8')).toBe('a{}');
    expect(existsSync(join(dir, 'src/new.css'))).toBe(false);
  });

  test('rejects paths outside the project', () => {
    const dir = proj();
    expect(() => insideProject(dir, '../x.css')).toThrow(/outside the project/);
    expect(() => insideProject(dir, '/etc/hosts')).toThrow(/outside the project/);
    expect(() => insideProject(dir, '.')).toThrow(/outside the project/);
  });

  test('rejects symlinks anywhere on the path', () => {
    const dir = proj();
    const outside = mkdtempSync(join(tmpdir(), 'sp-out-'));
    symlinkSync(outside, join(dir, 'linked'));
    expect(() => saveCheckpoint(dir, 'x', ['linked/a.css'])).toThrow(/symlink/);
  });

  test('rejects directories', () => {
    expect(() => saveCheckpoint(proj(), 'x', ['src'])).toThrow(/not a regular file/);
  });

  test('refuses a tampered manifest before writing anything', () => {
    const dir = proj();
    saveCheckpoint(dir, 'fix-1', ['src/a.css']);
    const manifest = join(dir, '.stretchproof/checkpoints/fix-1/manifest.json');
    const m = JSON.parse(readFileSync(manifest, 'utf8'));
    m.files.push({ path: '../../evil.css', existed: false });
    writeFileSync(manifest, JSON.stringify(m));
    writeFileSync(join(dir, 'src/a.css'), 'changed');
    expect(() => restoreCheckpoint(dir, 'fix-1')).toThrow(/outside the project/);
    expect(readFileSync(join(dir, 'src/a.css'), 'utf8')).toBe('changed');
  });

  test('CLI honours --project', async () => {
    const dir = proj();
    const io = captureIo(); // cwd is a different temp dir
    expect(await run(['checkpoint', 'save', 'p1', join(dir, 'src/a.css'), '--project', dir], io)).toBe(0);
    expect(existsSync(join(dir, '.stretchproof/checkpoints/p1/manifest.json'))).toBe(true);
  });
});
```

- [ ] **Step 2: Run `npx vitest run test/checkpoint.test.ts`.** Expected: FAIL (`insideProject` not exported; symlink/dir/tamper/--project cases fail).

- [ ] **Step 3: Implement** — replace `inside` and harden save/restore:

```ts
// src/baseline/checkpoint.ts (replacing inside/save/restore)
import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/** Project-relative path for `file`; throws for anything outside `root` or reached through a symlink. */
export function insideProject(root: string, file: string): string {
  const base = resolve(root);
  const rel = relative(base, resolve(base, file));
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error(`${file} is outside the project`);
  let cur = base;
  for (const part of rel.split(sep)) {
    cur = join(cur, part);
    let st;
    try {
      st = lstatSync(cur);
    } catch {
      break; // the rest of the path does not exist yet
    }
    if (st.isSymbolicLink()) throw new Error(`${file} goes through a symlink; checkpoints only cover regular files inside the project`);
  }
  return rel;
}

export function saveCheckpoint(root: string, id: string, files: string[]): Manifest {
  if (!ID.test(id)) throw new Error(`invalid checkpoint id "${id}"`);
  const rels = files.map((f) => insideProject(root, f));
  for (const rel of rels) {
    const src = join(root, rel);
    if (existsSync(src) && !lstatSync(src).isFile()) throw new Error(`${rel} is not a regular file`);
  }
  const dir = join(root, '.stretchproof', 'checkpoints', id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'files'), { recursive: true });
  const manifest: Manifest = { id, createdAt: new Date().toISOString(), files: [] };
  for (const rel of rels) {
    const src = join(root, rel);
    const existed = existsSync(src);
    if (existed) {
      mkdirSync(dirname(join(dir, 'files', rel)), { recursive: true });
      copyFileSync(src, join(dir, 'files', rel));
    }
    manifest.files.push({ path: rel, existed });
  }
  writeFileSync(join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export function restoreCheckpoint(root: string, id: string): Manifest {
  if (!ID.test(id)) throw new Error(`invalid checkpoint id "${id}"`);
  const dir = join(root, '.stretchproof', 'checkpoints', id);
  const path = join(dir, 'manifest.json');
  if (!existsSync(path)) throw new Error(`no checkpoint named "${id}"`);
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as Manifest;
  // Validate everything before touching the working tree, so a bad manifest changes nothing.
  for (const f of manifest.files) {
    insideProject(root, f.path);
    if (f.existed && !existsSync(join(dir, 'files', f.path))) throw new Error(`checkpoint ${id} is missing its copy of ${f.path}`);
  }
  for (const f of manifest.files) {
    const target = join(root, f.path);
    if (f.existed) {
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(join(dir, 'files', f.path), target);
    } else {
      rmSync(target, { force: true });
    }
  }
  return manifest;
}
```

In `cmdCheckpoint`, parse `--project` and resolve file arguments against `io.cwd`:

```ts
function cmdCheckpoint(args: string[], io: Io): number {
  const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { project: { type: 'string' } } });
  const [sub, id, ...files] = positionals;
  const project = resolve(io.cwd, values.project ?? '.');
  // ...existing branches, with saveCheckpoint(project, id, files.map((f) => resolve(io.cwd, f)))
  // and restoreCheckpoint/list/clear using `project`.
}
```

- [ ] **Step 4: Run `npx vitest run test/checkpoint.test.ts test/baseline.test.ts`.** Expected: PASS.
- [ ] **Step 5: `npm run typecheck && npm test`, then commit** `fix: harden checkpoint paths, validate manifests before restore, add --project`.

### Task 2: Config validation and `stretchproof doctor`

**Files:**
- Modify: `src/config/load.ts`
- Create: `src/cli/doctor.ts`
- Modify: `src/cli/index.ts` (route `doctor`, help text, surface unknown config keys)
- Test: `test/config.test.ts`, `test/doctor.test.ts`

**Interfaces:**
- Produces: `validateConfig(raw: unknown): { config: Config; errors: string[]; unknown: string[] }`; `loadConfig(dir)` throws `stretchproof.config.json: <errors joined by "; ">`; `runDoctor(opts: DoctorOptions): Promise<DoctorCheck[]>`; `interface DoctorCheck { name: string; status: 'ok' | 'warn' | 'fail'; detail: string; fix?: string }`.

- [ ] **Step 1: Failing tests**

```ts
// test/config.test.ts
import { expect, test } from 'vitest';
import { validateConfig } from '../src/config/load.ts';

test('accepts a full valid config', () => {
  const r = validateConfig({ baseUrl: 'http://localhost:3000', routes: ['/'], preset: 'quick', minWidth: 320, maxWidth: 1920, ignore: ['#chat'], disableRules: ['small-text'], failOn: 'warn', storageState: 'auth.json' });
  expect(r.errors).toEqual([]);
});

test('lists every problem and unknown key', () => {
  const r = validateConfig({ baseUrl: 'localhost', routes: ['about'], preset: 'huge', minWidth: -1, disableRules: ['nope'], failOn: 'fatal', extra: 1 });
  expect(r.errors).toEqual([
    'baseUrl must be an http(s) URL',
    'routes must be paths starting with "/"',
    'preset must be one of quick, standard, deep',
    'minWidth must be a positive integer',
    'disableRules has unknown rule "nope"',
    'failOn must be one of error, warn, info, none',
  ]);
  expect(r.unknown).toEqual(['extra']);
});

test('rejects a non-object', () => {
  expect(validateConfig([]).errors).toEqual(['config must be a JSON object']);
});
```

```ts
// test/doctor.test.ts
import { afterAll, beforeAll, expect, test } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';
import { FIXTURES, serveDir, type StaticServer } from './helpers/server.ts';

let server: StaticServer;
beforeAll(async () => { server = await serveDir(FIXTURES); });
afterAll(async () => { await server?.close(); });

test('passes in a healthy project', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ baseUrl: server.url }));
  expect(await run(['doctor', '--format', 'json'], io)).toBe(0);
  const checks = JSON.parse(io.stdout.join('\n'));
  expect(checks.find((c: { name: string }) => c.name === 'chromium').status).toBe('ok');
  expect(checks.find((c: { name: string }) => c.name === 'server').status).toBe('ok');
});

test('fails on an invalid config and says why', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ preset: 'huge' }));
  expect(await run(['doctor'], io)).toBe(1);
  expect(io.stdout.join('\n')).toMatch(/config.*preset must be one of/);
});

test('an unreachable server is a warning, not a failure', async () => {
  const io = captureIo();
  expect(await run(['doctor', 'http://127.0.0.1:9', '--format', 'json'], io)).toBe(0);
  const checks = JSON.parse(io.stdout.join('\n'));
  expect(checks.find((c: { name: string }) => c.name === 'server').status).toBe('warn');
});
```

- [ ] **Step 2: Run both test files.** Expected: FAIL (`validateConfig` missing, `doctor` unknown command).

- [ ] **Step 3: Implement `validateConfig`** in `src/config/load.ts`:

```ts
import { PRESETS } from '../sweep/widths.ts';

const SEVERITY_OR_NONE = ['error', 'warn', 'info', 'none'];
const posInt = (v: unknown) => Number.isInteger(v) && (v as number) > 0;
const nonNegInt = (v: unknown) => Number.isInteger(v) && (v as number) >= 0;
const strings = (v: unknown) => Array.isArray(v) && v.every((s) => typeof s === 'string');

export function validateConfig(raw: unknown): { config: Config; errors: string[]; unknown: string[] } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { config: {}, errors: ['config must be a JSON object'], unknown: [] };
  const c = raw as Record<string, unknown>;
  const errors: string[] = [];
  const known = new Set(['$schema', 'baseUrl', 'routes', 'maxRoutes', 'preset', 'minWidth', 'maxWidth', 'touchThreshold', 'settleMs', 'concurrency', 'failOn', 'ignore', 'disableRules', 'storageState']);
  if (c.baseUrl !== undefined && !(typeof c.baseUrl === 'string' && /^https?:\/\//.test(c.baseUrl))) errors.push('baseUrl must be an http(s) URL');
  if (c.routes !== undefined && !(strings(c.routes) && (c.routes as string[]).every((r) => r.startsWith('/')))) errors.push('routes must be paths starting with "/"');
  if (c.maxRoutes !== undefined && !posInt(c.maxRoutes)) errors.push('maxRoutes must be a positive integer');
  if (c.preset !== undefined && !PRESETS.includes(c.preset as Preset)) errors.push(`preset must be one of ${PRESETS.join(', ')}`);
  for (const k of ['minWidth', 'maxWidth', 'touchThreshold', 'concurrency'] as const) if (c[k] !== undefined && !posInt(c[k])) errors.push(`${k} must be a positive integer`);
  if (c.settleMs !== undefined && !nonNegInt(c.settleMs)) errors.push('settleMs must be a non-negative integer');
  if (posInt(c.minWidth) && posInt(c.maxWidth) && (c.minWidth as number) > (c.maxWidth as number)) errors.push('minWidth must not exceed maxWidth');
  if (c.failOn !== undefined && !SEVERITY_OR_NONE.includes(c.failOn as string)) errors.push(`failOn must be one of ${SEVERITY_OR_NONE.join(', ')}`);
  if (c.ignore !== undefined && !strings(c.ignore)) errors.push('ignore must be an array of CSS selectors');
  if (c.disableRules !== undefined) {
    if (!strings(c.disableRules)) errors.push('disableRules must be an array of rule ids');
    else for (const r of c.disableRules as string[]) if (!ALL_RULES.includes(r as RuleId)) errors.push(`disableRules has unknown rule "${r}"`);
  }
  if (c.storageState !== undefined && typeof c.storageState !== 'string') errors.push('storageState must be a file path');
  return { config: c as Config, errors, unknown: Object.keys(c).filter((k) => !known.has(k)) };
}

export function loadConfigReport(projectDir: string): { config: Config; errors: string[]; unknown: string[]; found: boolean } {
  const path = join(projectDir, CONFIG_FILE);
  if (!existsSync(path)) return { config: {}, errors: [], unknown: [], found: false };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    return { config: {}, errors: [`not valid JSON: ${(err as Error).message}`], unknown: [], found: true };
  }
  return { ...validateConfig(raw), found: true };
}

export function loadConfig(projectDir: string): Config {
  const r = loadConfigReport(projectDir);
  if (r.errors.length) throw new Error(`${CONFIG_FILE}: ${r.errors.join('; ')}`);
  return r.config;
}
```

(Keep `ALL_RULES` above `validateConfig` or hoist it; `RuleId` is already imported.)

In `src/cli/index.ts`, catch `loadConfig` errors as `UsageError` (exit 2 with the message), and in `cmdScan` print `stretchproof: ignoring unknown config key(s): …` to stderr when `format === 'terminal'`.

- [ ] **Step 4: Implement `src/cli/doctor.ts`**

```ts
import { accessSync, constants, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { loadConfigReport } from '../config/load.ts';

export interface DoctorCheck { name: string; status: 'ok' | 'warn' | 'fail'; detail: string; fix?: string }
export interface DoctorOptions { project: string; url?: string; version: string }

export async function runDoctor({ project, url, version }: DoctorOptions): Promise<DoctorCheck[]> {
  const checks: DoctorCheck[] = [];
  const major = Number(process.versions.node.split('.')[0]);
  checks.push(major >= 20
    ? { name: 'node', status: 'ok', detail: `Node ${process.versions.node}` }
    : { name: 'node', status: 'fail', detail: `Node ${process.versions.node}`, fix: 'Install Node 20 or newer (22+ recommended).' });
  checks.push({ name: 'stretchproof', status: 'ok', detail: version });

  try {
    const browser = await chromium.launch();
    checks.push({ name: 'chromium', status: 'ok', detail: `Chromium ${browser.version()}` });
    await browser.close();
  } catch (err) {
    const missing = /Executable doesn't exist/.test((err as Error).message);
    checks.push({ name: 'chromium', status: 'fail', detail: missing ? 'Playwright Chromium is not installed' : (err as Error).message.split('\n')[0],
      fix: missing ? 'npx playwright install chromium' : 'On Linux: npx playwright install --with-deps chromium' });
  }

  const cfg = loadConfigReport(project);
  if (!cfg.found) checks.push({ name: 'config', status: 'ok', detail: 'no stretchproof.config.json (defaults apply)' });
  else if (cfg.errors.length) checks.push({ name: 'config', status: 'fail', detail: cfg.errors.join('; '), fix: 'See docs/CONFIGURATION.md' });
  else checks.push({ name: 'config', status: cfg.unknown.length ? 'warn' : 'ok', detail: cfg.unknown.length ? `unknown key(s): ${cfg.unknown.join(', ')}` : 'valid' });

  let state: { baseUrl?: string } = {};
  try { state = JSON.parse(readFileSync(join(project, '.stretchproof', 'state.json'), 'utf8')); } catch { /* none */ }
  const target = url ?? cfg.config.baseUrl ?? state.baseUrl;
  if (!target) checks.push({ name: 'server', status: 'warn', detail: 'no URL known', fix: 'Pass a URL or set baseUrl in stretchproof.config.json.' });
  else {
    try {
      const res = await fetch(target, { signal: AbortSignal.timeout(3000) });
      checks.push({ name: 'server', status: res.status < 500 ? 'ok' : 'warn', detail: `${target} answered ${res.status}` });
    } catch {
      checks.push({ name: 'server', status: 'warn', detail: `${target} is not reachable`, fix: 'Start your dev server, then scan.' });
    }
  }

  try {
    mkdirSync(join(project, '.stretchproof'), { recursive: true });
    accessSync(join(project, '.stretchproof'), constants.W_OK);
    checks.push({ name: 'state-dir', status: 'ok', detail: '.stretchproof/ is writable' });
  } catch {
    checks.push({ name: 'state-dir', status: 'fail', detail: '.stretchproof/ is not writable', fix: 'Run from a writable project directory or pass --project.' });
  }

  for (const f of ['stretchproof.baseline.json', 'stretchproof.accepted.json']) {
    if (!existsSync(join(project, f))) continue;
    try {
      const data = JSON.parse(readFileSync(join(project, f), 'utf8'));
      checks.push({ name: f, status: Array.isArray(data.entries) ? 'ok' : 'fail', detail: Array.isArray(data.entries) ? `${data.entries.length} entr${data.entries.length === 1 ? 'y' : 'ies'}` : 'missing "entries"' });
    } catch (err) {
      checks.push({ name: f, status: 'fail', detail: (err as Error).message });
    }
  }
  return checks;
}
```

In `run()`, add `case 'doctor':` → parse `--project`, `--format json`, optional positional URL; print `✓/!/✖ name: detail` (+ `  → fix` lines) or JSON; return `checks.some(c => c.status === 'fail') ? 1 : 0`. Add `stretchproof doctor [url]` to `HELP`.

- [ ] **Step 5: Run `npx vitest run test/config.test.ts test/doctor.test.ts test/cli.test.ts`.** Expected: PASS.
- [ ] **Step 6: Typecheck, full tests, commit** `feat: validate config and add stretchproof doctor`.

### Task 3: CLI resolver (`sp.mjs`)

**Files:**
- Rewrite: `plugin/scripts/sp.mjs`
- Test: `test/sp.test.ts`

**Interfaces:**
- Produces: `CLI_RANGE = '^0.1'`; `satisfies(version: string, range?: string): boolean`; `resolveCli(cwd, env?, platform?) → { cmd: string, pre: string[], via: 'STRETCHPROOF_BIN'|'project'|'path'|'npx'|'npx-cache', entry?: string, version?: string, compatible: boolean, shell?: boolean }`; `run(args, cwd, env?) → number`. CLI: `node sp.mjs --which` prints `<via> <entry or command> <version> <compatible|INCOMPATIBLE>`.

- [ ] **Step 1: Failing tests**

```ts
// test/sp.test.ts
import { describe, expect, test } from 'vitest';
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
// @ts-ignore - plain ESM script
import { resolveCli, satisfies } from '../plugin/scripts/sp.mjs';

function fakePackage(dir: string, version: string) {
  mkdirSync(join(dir, 'dist'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'stretchproof', version }));
  writeFileSync(join(dir, 'dist/cli.js'), 'console.log("fake")');
  return join(dir, 'dist/cli.js');
}
const tmp = () => mkdtempSync(join(tmpdir(), 'sp-res-'));

describe('satisfies', () => {
  test.each([
    ['0.1.0', true], ['0.1.9', true], ['0.2.0', false], ['1.0.0', false], ['0.0.9', false], ['0.1.0-beta.1', false],
  ])('%s vs ^0.1 → %s', (v, ok) => expect(satisfies(v, '^0.1')).toBe(ok));
  test('caret on 1.x allows minors', () => {
    expect(satisfies('1.4.2', '^1.2')).toBe(true);
    expect(satisfies('2.0.0', '^1.2')).toBe(false);
  });
});

describe('resolveCli', () => {
  const empty = { PATH: '' };
  test('STRETCHPROOF_BIN wins', () => {
    const r = resolveCli(tmp(), { ...empty, STRETCHPROOF_BIN: '/x/cli.js' });
    expect(r).toMatchObject({ cmd: process.execPath, pre: ['/x/cli.js'], via: 'STRETCHPROOF_BIN', compatible: true });
  });
  test('finds the project install from a nested directory, runs it with node', () => {
    const root = tmp();
    const entry = fakePackage(join(root, 'node_modules/stretchproof'), '0.1.3');
    mkdirSync(join(root, 'apps/web'), { recursive: true });
    const r = resolveCli(join(root, 'apps/web'), empty);
    expect(r).toMatchObject({ cmd: process.execPath, pre: [entry], via: 'project', version: '0.1.3', compatible: true });
  });
  test('flags an incompatible project version', () => {
    const root = tmp();
    fakePackage(join(root, 'node_modules/stretchproof'), '0.2.0');
    expect(resolveCli(root, empty).compatible).toBe(false);
  });
  test('finds a global install on PATH (posix symlink layout)', () => {
    const prefix = tmp();
    const entry = fakePackage(join(prefix, 'lib/node_modules/stretchproof'), '0.1.0');
    mkdirSync(join(prefix, 'bin'));
    symlinkSync(entry, join(prefix, 'bin/stretchproof'));
    const r = resolveCli(tmp(), { PATH: join(prefix, 'bin') }, 'linux');
    expect(r).toMatchObject({ via: 'path', version: '0.1.0', cmd: process.execPath });
  });
  test('finds a global install on PATH (windows shim layout)', () => {
    const prefix = tmp();
    fakePackage(join(prefix, 'node_modules/stretchproof'), '0.1.0');
    writeFileSync(join(prefix, 'stretchproof.cmd'), '@echo off');
    const r = resolveCli(tmp(), { PATH: ['/nope', prefix].join(delimiter) }, 'win32');
    expect(r).toMatchObject({ via: 'path', version: '0.1.0', cmd: process.execPath });
    expect(r.shell).toBeFalsy();
  });
  test('falls back to npx with the pinned range; hooks never download', () => {
    expect(resolveCli(tmp(), empty, 'linux')).toMatchObject({ cmd: 'npx', pre: ['-y', 'stretchproof@^0.1'], via: 'npx' });
    expect(resolveCli(tmp(), { ...empty, STRETCHPROOF_NO_INSTALL: '1' }, 'linux')).toMatchObject({ pre: ['--no-install', 'stretchproof@^0.1'], via: 'npx-cache' });
  });
});

test('--which reports the resolution', () => {
  const root = tmp();
  fakePackage(join(root, 'node_modules/stretchproof'), '0.1.0');
  const r = spawnSync(process.execPath, [join(process.cwd(), 'plugin/scripts/sp.mjs'), '--which'], { cwd: root, encoding: 'utf8', env: { ...process.env, STRETCHPROOF_BIN: '' } });
  expect(r.stdout).toMatch(/^project .*cli\.js 0\.1\.0 compatible/);
});
```

- [ ] **Step 2: Run `npx vitest run test/sp.test.ts`.** Expected: FAIL.

- [ ] **Step 3: Rewrite `plugin/scripts/sp.mjs`**

```js
#!/usr/bin/env node
// Resolve and run the stretchproof CLI from a skill, plugin or hook. Plain Node, no dependencies.
// Order: $STRETCHPROOF_BIN, the nearest node_modules/stretchproof, a global install on PATH, then npx.
// STRETCHPROOF_NO_INSTALL=1 (hooks set it) never downloads anything.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLI_RANGE = '^0.1';

/** Caret ranges only (`^M.m` or `^M.m.p`), which is all this project uses. Prereleases never match. */
export function satisfies(version, range = CLI_RANGE) {
  const v = /^(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '');
  const r = /^\^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(range);
  if (!v || !r) return false;
  const [M, m, p] = v.slice(1).map(Number);
  const [RM, Rm, Rp = 0] = r.slice(1).map((x) => Number(x ?? 0));
  if (RM > 0) return M === RM && (m > Rm || (m === Rm && p >= Rp));
  return M === 0 && m === Rm && p >= Rp;
}

function fromPackageDir(pkgDir, via) {
  const entry = join(pkgDir, 'dist', 'cli.js');
  if (!existsSync(entry)) return null;
  let version;
  try {
    version = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')).version;
  } catch {
    version = undefined;
  }
  return { cmd: process.execPath, pre: [entry], via, entry, version, compatible: satisfies(version) };
}

function onPath(env, platform) {
  for (const dir of (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : delimiter).filter(Boolean)) {
    if (platform === 'win32') {
      if (existsSync(join(dir, 'stretchproof.cmd'))) {
        const hit = fromPackageDir(join(dir, 'node_modules', 'stretchproof'), 'path');
        if (hit) return hit;
      }
      continue;
    }
    const bin = join(dir, 'stretchproof');
    if (!existsSync(bin)) continue;
    try {
      const real = realpathSync(bin);
      if (real.endsWith(join('dist', 'cli.js'))) {
        const hit = fromPackageDir(dirname(dirname(real)), 'path');
        if (hit) return hit;
      }
    } catch {
      // unreadable link: keep looking
    }
  }
  return null;
}

export function resolveCli(cwd, env = process.env, platform = process.platform) {
  if (env.STRETCHPROOF_BIN) return { cmd: process.execPath, pre: [env.STRETCHPROOF_BIN], via: 'STRETCHPROOF_BIN', entry: env.STRETCHPROOF_BIN, compatible: true };
  for (let dir = cwd; ; dir = dirname(dir)) {
    const hit = fromPackageDir(join(dir, 'node_modules', 'stretchproof'), 'project');
    if (hit) return hit;
    if (dirname(dir) === dir) break;
  }
  const global = onPath(env, platform);
  if (global) return global;
  const spec = `stretchproof@${CLI_RANGE}`;
  const pre = env.STRETCHPROOF_NO_INSTALL ? ['--no-install', spec] : ['-y', spec];
  const via = env.STRETCHPROOF_NO_INSTALL ? 'npx-cache' : 'npx';
  if (platform !== 'win32') return { cmd: 'npx', pre, via, compatible: true };
  // Windows: run npm's npx-cli.js with node directly, so no shell parses the arguments.
  const npxCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  if (existsSync(npxCli)) return { cmd: process.execPath, pre: [npxCli, ...pre], via, compatible: true };
  return { cmd: 'npx.cmd', pre, via, compatible: true, shell: true };
}

const UNSAFE_FOR_CMD = /["%!^&|<>\r\n]/;

export function run(args, cwd, env = process.env) {
  const cli = resolveCli(cwd, env);
  if (!cli.compatible) {
    process.stderr.write(`stretchproof: found ${cli.version ?? 'unknown version'} at ${cli.entry}, but this skill expects ${CLI_RANGE}. Install a matching version: npm i -D stretchproof@${CLI_RANGE}\n`);
  }
  if (cli.shell && args.some((a) => UNSAFE_FOR_CMD.test(a))) {
    process.stderr.write('stretchproof: an argument contains characters cmd.exe would interpret; install stretchproof in the project (npm i -D stretchproof) and retry.\n');
    return 2;
  }
  const r = spawnSync(cli.cmd, [...cli.pre, ...args], { stdio: 'inherit', cwd, shell: Boolean(cli.shell) });
  if (r.error) {
    process.stderr.write(`stretchproof: could not start the CLI (${r.error.message}). Run "npx stretchproof doctor" or see docs/TROUBLESHOOTING.md.\n`);
    return 2;
  }
  return r.status ?? 2;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);
if (isMain) {
  const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const args = process.argv.slice(2);
  if (args[0] === '--which') {
    const cli = resolveCli(cwd);
    console.log(`${cli.via} ${cli.entry ?? [cli.cmd, ...cli.pre].join(' ')} ${cli.version ?? '-'} ${cli.compatible ? 'compatible' : 'INCOMPATIBLE'}`);
    process.exit(0);
  }
  process.exit(run(args, cwd));
}
```

Update `plugin/scripts/guard.mjs` `scan()` to pass `shell: Boolean(cli.shell)` and to return `null` when `!cli.compatible` (hooks stay silent on a mismatched CLI).

- [ ] **Step 4: Run `npx vitest run test/sp.test.ts test/guard.test.ts`.** Expected: PASS.
- [ ] **Step 5: Typecheck, full tests, commit** `fix: resolve global installs, run the CLI without a shell, check its version`.

### Task 4: Guard adapters, local-only scanning, detached baseline

**Files:**
- Create: `plugin/scripts/guard-agents.mjs`
- Modify: `plugin/scripts/guard.mjs`, `plugin/scripts/guard-lib.mjs`
- Test: `test/guard-agents.test.ts`; extend `test/guard.test.ts` (e2e over agents)

**Interfaces:**
- Produces: `AGENTS`, `parseArgs(argv) → { mode, agent, detach, session?, project? }`, `normalizeInput(agent, input, env, cwd) → { sessionId, projectDir }`, `formatOutput(agent, output) → string | null`, `guardDataDir(env, agent) → string`; `guard-lib.mjs` gains `isLocalUrl(url: string): boolean`.

- [ ] **Step 1: Failing tests**

```ts
// test/guard-agents.test.ts
import { describe, expect, test } from 'vitest';
// @ts-ignore - plain ESM
import { formatOutput, normalizeInput, parseArgs } from '../plugin/scripts/guard-agents.mjs';
// @ts-ignore - plain ESM
import { isLocalUrl } from '../plugin/scripts/guard-lib.mjs';

const block = { decision: 'block', reason: 'stretchproof: 1 new issue' };

describe('inputs', () => {
  test('claude/codex snake_case', () => {
    expect(normalizeInput('codex', { session_id: 's', cwd: '/p' }, {}, '/x')).toEqual({ sessionId: 's', projectDir: '/p' });
  });
  test('copilot agentStop camelCase', () => {
    expect(normalizeInput('copilot', { sessionId: 'c', cwd: '/p' }, {}, '/x')).toEqual({ sessionId: 'c', projectDir: '/p' });
  });
  test('cursor conversation id and workspace roots', () => {
    expect(normalizeInput('cursor', { conversation_id: 'k', workspace_roots: ['/w'] }, {}, '/x')).toEqual({ sessionId: 'k', projectDir: '/w' });
  });
  test('gemini env', () => {
    expect(normalizeInput('gemini', {}, { GEMINI_PROJECT_DIR: '/g', GEMINI_SESSION_ID: 'g1' }, '/x')).toEqual({ sessionId: 'g1', projectDir: '/g' });
  });
});

describe('outputs', () => {
  test.each(['claude', 'codex', 'copilot', 'gemini'])('%s uses decision/reason', (agent) => {
    expect(JSON.parse(formatOutput(agent, block))).toEqual(block);
  });
  test('cursor uses followup_message', () => {
    expect(JSON.parse(formatOutput('cursor', block))).toEqual({ followup_message: block.reason });
  });
  test('notes go only where a message field exists', () => {
    const note = { systemMessage: 'idle' };
    expect(formatOutput('claude', note)).toContain('idle');
    expect(formatOutput('gemini', note)).toContain('idle');
    expect(formatOutput('cursor', note)).toBeNull();
    expect(formatOutput('copilot', note)).toBeNull();
    expect(formatOutput('claude', null)).toBeNull();
  });
});

test('args', () => {
  expect(parseArgs(['session-start', '--agent', 'cursor', '--detach'])).toMatchObject({ mode: 'session-start', agent: 'cursor', detach: true });
  expect(parseArgs(['stop'])).toMatchObject({ mode: 'stop', agent: 'claude', detach: false });
  expect(() => parseArgs(['stop', '--agent', 'nope'])).toThrow();
});

test.each([
  ['http://localhost:3000', true], ['http://127.0.0.1:5173', true], ['http://[::1]:8080', true], ['http://app.localhost', true],
  ['http://192.168.1.20:3000', true], ['http://10.0.0.5', true], ['http://172.20.0.2', true], ['http://0.0.0.0:3000', true],
  ['https://example.com', false], ['http://172.32.0.1', false], ['not a url', false],
])('isLocalUrl(%s) = %s', (u, ok) => expect(isLocalUrl(u)).toBe(ok));
```

Add to `test/guard.test.ts` → `describe('end to end')`: parameterise the existing block/pass test over `['claude', 'codex', 'cursor', 'copilot', 'gemini']`, passing `--agent <a>` and the agent's stdin shape (`{session_id,cwd}` / `{sessionId,cwd}` / `{conversation_id,workspace_roots:[dir]}` / env `GEMINI_PROJECT_DIR`), and assert `followup_message` for cursor, `decision:'block'` otherwise. Add a test that a config `baseUrl` of `https://example.com` produces no scan (inject `scan` that throws) and a one-time `systemMessage` mentioning `STRETCHPROOF_GUARD_ALLOW_REMOTE`.

- [ ] **Step 2: Run the two files.** Expected: FAIL.

- [ ] **Step 3: Implement `guard-agents.mjs`**

```js
// Per-agent hook adapters for the guard. Plain Node, no dependencies.
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const AGENTS = ['claude', 'codex', 'cursor', 'copilot', 'gemini'];
const MODES = ['session-start', 'stop', 'baseline'];

export function parseArgs(argv) {
  const [mode, ...rest] = argv;
  if (!MODES.includes(mode)) throw new Error(`mode must be one of ${MODES.join(', ')}`);
  const opt = (name) => {
    const i = rest.indexOf(`--${name}`);
    return i >= 0 ? rest[i + 1] : undefined;
  };
  const agent = opt('agent') ?? 'claude';
  if (!AGENTS.includes(agent)) throw new Error(`--agent must be one of ${AGENTS.join(', ')}`);
  return { mode, agent, detach: rest.includes('--detach'), session: opt('session'), project: opt('project') };
}

export function normalizeInput(agent, input, env, cwd) {
  const sessionId = input.session_id ?? input.sessionId ?? input.conversation_id ?? env.GEMINI_SESSION_ID ?? 'default';
  const projectDir = env.CLAUDE_PROJECT_DIR || env.GEMINI_PROJECT_DIR || input.cwd || input.workspace_roots?.[0] || cwd;
  return { sessionId: String(sessionId), projectDir };
}

/** JSON line to print for this agent, or null for silence. */
export function formatOutput(agent, output) {
  if (!output) return null;
  if (output.decision === 'block') {
    return JSON.stringify(agent === 'cursor' ? { followup_message: output.reason } : { decision: 'block', reason: output.reason });
  }
  if (output.systemMessage && ['claude', 'codex', 'gemini'].includes(agent)) return JSON.stringify({ systemMessage: output.systemMessage });
  return null;
}

/** Plugin data dir when the host provides one, else a private per-user temp dir. */
export function guardDataDir(env, agent) {
  const dir = env.CLAUDE_PLUGIN_DATA || env.PLUGIN_DATA || join(tmpdir(), `stretchproof-guard-${process.getuid?.() ?? 'user'}`, agent);
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}
```

- [ ] **Step 4: `guard-lib.mjs` changes**

```js
/** Loopback, *.localhost and private-network hosts. The guard never scans anything else unless allowed by env. */
export function isLocalUrl(url) {
  let host;
  try {
    host = new URL(url).hostname.replace(/^\[|\]$/g, '');
  } catch {
    return false;
  }
  if (host === 'localhost' || host.endsWith('.localhost') || host === '::1' || host === '0.0.0.0') return true;
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31);
}
```

In `onStop`, after `const url = knownUrl(...)`: if `!isLocalUrl(url) && !deps.allowRemote`, return the one-time note `stretchproof guard skipped ${url}: it only checks local dev servers. Set STRETCHPROOF_GUARD_ALLOW_REMOTE=1 to allow it.` (stored as `state.remoteNoted`). Same check in `onSessionStart` (return state without scanning). Change the two `/stretchproof:scan` mentions to `the stretchproof scan skill (or \`stretchproof scan\`)`.

- [ ] **Step 5: Rewrite `guard.mjs` main** to: parse args (bad args → exit 0 silently, hooks must not break sessions); read stdin; `normalizeInput`; `guardDataDir`; pass `allowRemote: process.env.STRETCHPROOF_GUARD_ALLOW_REMOTE === '1'`; modes:
  - `session-start` without `--detach`: current behaviour.
  - `session-start --detach`: write the start state, then `spawn(process.execPath, [thisFile, 'baseline', '--agent', agent, '--session', sessionId, '--project', projectDir], { detached: true, stdio: 'ignore', env }).unref()` and return.
  - `baseline`: run `onSessionStart` with `--session/--project`, merge into the state file.
  - `stop`: current logic, output via `formatOutput(agent, output)`.

- [ ] **Step 6: Run guard tests; check the early-exit timing test still passes (< 1 s).** Expected: PASS.
- [ ] **Step 7: Typecheck, full tests, commit** `feat: guard adapters for Codex, Cursor, Copilot and Gemini; scan local servers only`.

## Phase 2: Portable skills and installation

### Task 5: Portable skills and generator

**Files:**
- Modify: `plugin/skills/scan/SKILL.md`, `plugin/skills/fix/SKILL.md`
- Create: `scripts/sync-skills.mjs`, `test/helpers/skill-spec.ts`, `test/skills.test.ts`
- Generated: `plugin/skills/*/scripts/*.mjs`, `skills/stretchproof-{scan,fix}/**`
- Modify: `package.json` (`"skills": "node scripts/sync-skills.mjs"`, `"build"` runs it first)

**Interfaces:**
- Produces: `syncSkills({ check: boolean }) → { stale: string[] }`; `validateSkill(dir, { plugin: boolean }) → string[]` (problems); generated skill frontmatter:

```yaml
---
name: stretchproof-fix
description: <same as source>
license: MIT
metadata:
  author: stretchproof
  version: "0.1.0"
---
<!-- Generated from plugin/skills/fix by scripts/sync-skills.mjs. Edit the source, then run npm run skills. -->
```

- [ ] **Step 1: Failing test**

```ts
// test/skills.test.ts
import { expect, test } from 'vitest';
import { join } from 'node:path';
// @ts-ignore - plain ESM
import { syncSkills } from '../scripts/sync-skills.mjs';
import { validateSkill } from './helpers/skill-spec.ts';

test('generated skills are up to date (run npm run skills)', async () => {
  expect((await syncSkills({ check: true })).stale).toEqual([]);
});

test.each([
  ['plugin/skills/scan', true], ['plugin/skills/fix', true],
  ['skills/stretchproof-scan', false], ['skills/stretchproof-fix', false],
])('%s follows the Agent Skills spec', (dir, plugin) => {
  expect(validateSkill(join(process.cwd(), dir), { plugin })).toEqual([]);
});
```

`test/helpers/skill-spec.ts` checks, per agentskills.io/specification: frontmatter present; keys ⊆ `name, description, license, compatibility, metadata, allowed-tools` (+ `argument-hint` when `plugin`); `name` matches `^[a-z0-9]+(-[a-z0-9]+)*$`, ≤ 64 chars, equals the directory name; `description` 1–1024 chars; body < 500 lines; no `${CLAUDE_` anywhere; every `scripts/…`, `references/…` path and relative Markdown link in the body exists inside the skill directory.

- [ ] **Step 2: Run.** Expected: FAIL (generator missing, bodies contain `${CLAUDE_PLUGIN_ROOT}`).

- [ ] **Step 3: Edit canonical skills.** In both SKILL.md files replace the invocation paragraph with:

```md
Run the CLI with `node scripts/sp.mjs <command>` (written `sp` below). The path is relative to this skill's directory: use its absolute path when your shell is in the project root. `sp` uses the project's stretchproof install, a global one, or `npx stretchproof@^0.1`. If it reports a missing browser, run `npx playwright install chromium` once. Run every command from the project root.
```

Replace `Offer /stretchproof:fix` with `Offer to run the stretchproof fix skill (\`/stretchproof:fix\` in Claude Code, \`stretchproof-fix\` elsewhere)`; replace "with the Bash tool's background option" with "as a background process"; replace "Claude" with "the agent" where it names the actor. No behavioural change: safe vs design-changing classification, checkpoint/re-check/revert loop and "Never do this" stay verbatim.

- [ ] **Step 4: Write `scripts/sync-skills.mjs`**

```js
#!/usr/bin/env node
// Generates the portable skills and the script copies from plugin/. `--check` reports stale files instead.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const SCRIPTS = { scan: ['sp.mjs'], fix: ['sp.mjs', 'guard.mjs', 'guard-lib.mjs', 'guard-agents.mjs'] };

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? listFiles(join(dir, n)) : [join(dir, n)]));
}

function portable(skillMd, name, source) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(skillMd);
  if (!m) throw new Error(`${source}: missing frontmatter`);
  const desc = /^description: (.*)$/m.exec(m[1])?.[1];
  const front = ['---', `name: ${name}`, `description: ${desc}`, 'license: MIT', 'metadata:', '  author: stretchproof', `  version: "${pkg.version}"`, '---'].join('\n');
  return `${front}\n<!-- Generated from ${source} by scripts/sync-skills.mjs. Edit the source, then run npm run skills. -->\n${skillMd.slice(m[0].length)}`;
}

function expected() {
  const files = new Map();
  for (const [skill, scripts] of Object.entries(SCRIPTS)) {
    const src = join(root, 'plugin', 'skills', skill);
    const out = join(root, 'skills', `stretchproof-${skill}`);
    for (const s of scripts) {
      const body = readFileSync(join(root, 'plugin', 'scripts', s), 'utf8');
      files.set(join(src, 'scripts', s), body);
      files.set(join(out, 'scripts', s), body);
    }
    for (const f of listFiles(src)) {
      const rel = relative(src, f);
      if (rel.startsWith('scripts')) continue;
      const body = readFileSync(f, 'utf8');
      files.set(join(out, rel), rel === 'SKILL.md' ? portable(body, `stretchproof-${skill}`, `plugin/skills/${skill}`) : body);
    }
  }
  return files;
}

export async function syncSkills({ check = false } = {}) {
  const want = expected();
  const managed = [...Object.keys(SCRIPTS).flatMap((s) => [...listFiles(join(root, 'skills', `stretchproof-${s}`)), ...listFiles(join(root, 'plugin', 'skills', s, 'scripts'))])];
  const stale = [];
  for (const [path, body] of want) if (!existsSync(path) || readFileSync(path, 'utf8') !== body) stale.push(relative(root, path));
  for (const path of managed) if (!want.has(path)) stale.push(relative(root, path));
  if (!check) {
    for (const path of managed) if (!want.has(path)) rmSync(path);
    for (const [path, body] of want) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, body);
    }
  }
  return { stale };
}

if (fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes('--check');
  const { stale } = await syncSkills({ check });
  if (check && stale.length) {
    console.error(`stale generated skill files (run npm run skills):\n  ${stale.join('\n  ')}`);
    process.exit(1);
  }
  console.log(check ? 'skills up to date' : `skills synced (${stale.length} file(s) updated)`);
}
```

- [ ] **Step 5: `npm run skills`, then run `npx vitest run test/skills.test.ts`.** Expected: PASS. Then `claude plugin validate plugin`. Expected: `✔ Validation passed`.
- [ ] **Step 6: Typecheck, full tests, commit** `feat: portable Agent Skills generated from the plugin skills`.

### Task 6: `stretchproof setup <agent>`

**Files:**
- Create: `src/cli/setup.ts`
- Modify: `src/cli/index.ts` (route + help), `package.json` (`"files": ["dist", "skills"]`)
- Test: `test/setup.test.ts`

**Interfaces:**
- Consumes: `skills/stretchproof-*` (Task 5), guard `--agent`/`--detach` (Task 4).
- Produces: `setup(opts: SetupOptions): SetupResult` with
  `SetupOptions = { project: string; agent: Agent; user?: boolean; guard?: boolean; remove?: boolean; dryRun?: boolean; force?: boolean; home?: string; skillsSource?: string }`,
  `SetupResult = { changes: Array<{ action: 'write' | 'remove' | 'skip'; path: string; note?: string }>; next: string[] }`,
  `Agent = 'claude' | 'codex' | 'cursor' | 'copilot' | 'gemini' | 'opencode' | 'generic'`.

Behaviour (KTD29):

| Agent | Skills | Guard (unless `--no-guard`, never with `--user`) | Next steps printed |
|---|---|---|---|
| claude, codex | none (plugin is native) | none | exact plugin install commands |
| cursor | `.agents/skills/stretchproof-{scan,fix}` | merge into `.cursor/hooks.json`: `sessionStart` `node .agents/skills/stretchproof-fix/scripts/guard.mjs session-start --agent cursor --detach` (timeout 10), `stop` `… stop --agent cursor` (timeout 90, `loop_limit` 2) | restart Cursor |
| copilot | same | write `.github/hooks/stretchproof.json`: `sessionStart` and `agentStop` with `bash` and `powershell` commands, `timeoutSec` 10 / 90 | commit the file; cloud agent reads `.github/hooks` |
| gemini | same | merge into `.gemini/settings.json` `hooks.SessionStart` and `hooks.AfterAgent`: `[{ "hooks": [{ "name": "stretchproof-guard", "type": "command", "command": "node \"$GEMINI_PROJECT_DIR/.agents/skills/stretchproof-fix/scripts/guard.mjs\" stop --agent gemini", "timeout": 90000 }] }]` | approve project hooks when Gemini asks |
| opencode, generic | same | none (KTD28) | how to run the skills |

Rules: own entries are those whose command contains `stretchproof-fix/scripts/guard.mjs`; re-running replaces them (idempotent); unrelated entries and keys are preserved byte-for-byte in value; an unparsable target file → error, nothing written; an existing `stretchproof-*` skill directory without `metadata.author: stretchproof` → `skip` unless `--force`; `--remove` deletes only our skill dirs and hook entries (and `.github/hooks/stretchproof.json`); `--dry-run` returns the same `changes` and writes nothing; `--user` targets `~/.agents/skills`.

- [ ] **Step 1: Failing tests** (`test/setup.test.ts`) — each with a fresh temp project and `skillsSource` = repo `skills/`:
  1. `cursor` fresh: both skill dirs exist with `SKILL.md` and `scripts/guard.mjs`; `.cursor/hooks.json` equals `{ version: 1, hooks: { sessionStart: [ours], stop: [ours] } }`.
  2. `cursor` with existing `{"version":1,"hooks":{"stop":[{"command":"./mine.sh"}]}}`: mine kept first, ours appended; running setup twice leaves exactly one of ours.
  3. `cursor --remove` after (2): file back to only `./mine.sh`; skill dirs gone.
  4. invalid JSON in `.cursor/hooks.json` → throws `/not valid JSON/`, file unchanged, no skills written.
  5. foreign `.agents/skills/stretchproof-fix/SKILL.md` (no metadata) → `skip`; with `force` → overwritten.
  6. `--dry-run` → `changes` non-empty, no files created.
  7. `copilot` → `.github/hooks/stretchproof.json` with `agentStop[0].bash` containing `--agent copilot`.
  8. `gemini` with existing `{"theme":"x","hooks":{"AfterAgent":[{"hooks":[{"name":"other","type":"command","command":"x"}]}]}}` → `theme` kept, `other` kept, ours added.
  9. `generic --user` with `home` = temp dir → skills in `<home>/.agents/skills`, no hook files.
  10. Installed guard actually runs: after (1), spawn `node .agents/skills/stretchproof-fix/scripts/guard.mjs stop --agent cursor` with stdin `{"conversation_id":"t","workspace_roots":["<proj>"]}` → exit 0 in < 1 s, empty stdout (no URL known yet → note suppressed for cursor).
  11. CLI: `run(['setup', 'claude'], io)` → 0 and prints `/plugin marketplace add sabbirsami/stretchproof`; `run(['setup', 'nope'], io)` → 2.

- [ ] **Step 2: Run.** Expected: FAIL.

- [ ] **Step 3: Implement `src/cli/setup.ts`**

```ts
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SETUP_AGENTS = ['claude', 'codex', 'cursor', 'copilot', 'gemini', 'opencode', 'generic'] as const;
export type Agent = (typeof SETUP_AGENTS)[number];
export const SKILL_NAMES = ['stretchproof-scan', 'stretchproof-fix'] as const;
const GUARD = '.agents/skills/stretchproof-fix/scripts/guard.mjs';
const OURS = 'stretchproof-fix/scripts/guard.mjs';

export interface SetupOptions { project: string; agent: Agent; user?: boolean; guard?: boolean; remove?: boolean; dryRun?: boolean; force?: boolean; home?: string; skillsSource?: string }
export interface Change { action: 'write' | 'remove' | 'skip'; path: string; note?: string }
export interface SetupResult { changes: Change[]; next: string[] }

export function bundledSkillsDir(from = fileURLToPath(import.meta.url)): string {
  for (let dir = dirname(from); ; dir = dirname(dir)) {
    if (existsSync(join(dir, 'skills', 'stretchproof-fix', 'SKILL.md'))) return join(dir, 'skills');
    if (dirname(dir) === dir) throw new Error('bundled skills not found; reinstall stretchproof');
  }
}

const isOurSkill = (dir: string) => {
  try {
    return /\n\s+author: stretchproof\n/.test(readFileSync(join(dir, 'SKILL.md'), 'utf8'));
  } catch {
    return false;
  }
};

function readJsonFile(path: string): Record<string, any> {
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    throw new Error(`${path} is not valid JSON (${(err as Error).message}); fix it or pass --no-guard`);
  }
}

const isOurs = (entry: unknown) => JSON.stringify(entry).includes(OURS);
const guardCmd = (mode: string, agent: string, extra = '') => `node ${GUARD} ${mode} --agent ${agent}${extra}`;

/** Returns the new JSON for each hook file this agent uses (removing ours first; adding back unless removing). */
function hookFiles(project: string, agent: Agent, remove: boolean): Array<{ path: string; value: Record<string, any> | null }> {
  if (agent === 'cursor') {
    const path = join(project, '.cursor', 'hooks.json');
    const cur = readJsonFile(path);
    const hooks = { ...(cur.hooks ?? {}) };
    for (const ev of ['sessionStart', 'stop']) hooks[ev] = (hooks[ev] ?? []).filter((e: unknown) => !isOurs(e));
    if (!remove) {
      hooks.sessionStart.push({ command: guardCmd('session-start', 'cursor', ' --detach'), timeout: 10 });
      hooks.stop.push({ command: guardCmd('stop', 'cursor'), timeout: 90, loop_limit: 2 });
    }
    for (const ev of ['sessionStart', 'stop']) if (!hooks[ev].length) delete hooks[ev];
    return [{ path, value: { ...cur, version: cur.version ?? 1, hooks } }];
  }
  if (agent === 'copilot') {
    const path = join(project, '.github', 'hooks', 'stretchproof.json');
    if (remove) return [{ path, value: null }];
    const entry = (mode: string, extra: string, timeoutSec: number) => ({ type: 'command', bash: guardCmd(mode, 'copilot', extra), powershell: guardCmd(mode, 'copilot', extra), timeoutSec });
    return [{ path, value: { version: 1, hooks: { sessionStart: [entry('session-start', ' --detach', 10)], agentStop: [entry('stop', '', 90)] } } }];
  }
  if (agent === 'gemini') {
    const path = join(project, '.gemini', 'settings.json');
    const cur = readJsonFile(path);
    const hooks = { ...(cur.hooks ?? {}) };
    const cmd = (mode: string, extra = '') => `node "$GEMINI_PROJECT_DIR/${GUARD}" ${mode} --agent gemini${extra}`;
    for (const ev of ['SessionStart', 'AfterAgent']) hooks[ev] = (hooks[ev] ?? []).filter((e: unknown) => !isOurs(e));
    if (!remove) {
      hooks.SessionStart.push({ hooks: [{ name: 'stretchproof-guard', type: 'command', command: cmd('session-start', ' --detach'), timeout: 10000 }] });
      hooks.AfterAgent.push({ hooks: [{ name: 'stretchproof-guard', type: 'command', command: cmd('stop'), timeout: 90000 }] });
    }
    for (const ev of ['SessionStart', 'AfterAgent']) if (!hooks[ev].length) delete hooks[ev];
    const next = { ...cur, hooks };
    if (!Object.keys(hooks).length) delete next.hooks;
    return [{ path, value: next }];
  }
  return [];
}

const PLUGIN_STEPS: Record<string, string[]> = {
  claude: ['In Claude Code run:', '  /plugin marketplace add sabbirsami/stretchproof', '  /plugin install stretchproof@stretchproof'],
  codex: ['In a terminal run:', '  codex plugin marketplace add sabbirsami/stretchproof', '  codex plugin add stretchproof@stretchproof', 'Then start a new Codex session and approve the guard hooks with /hooks.'],
};

export function setup(o: SetupOptions): SetupResult {
  if (o.agent === 'claude' || o.agent === 'codex') return { changes: [], next: PLUGIN_STEPS[o.agent] };
  const changes: Change[] = [];
  const withGuard = o.guard !== false && !o.user && ['cursor', 'copilot', 'gemini'].includes(o.agent);
  // Plan hook edits first: an unparsable file aborts before anything is written.
  const hooks = withGuard || o.remove ? hookFiles(o.project, o.agent, Boolean(o.remove)) : [];
  const skillsRoot = o.user ? join(o.home ?? homedir(), '.agents', 'skills') : join(o.project, '.agents', 'skills');
  const source = o.skillsSource ?? bundledSkillsDir();
  const writes: Array<() => void> = [];
  for (const name of SKILL_NAMES) {
    const dest = join(skillsRoot, name);
    if (existsSync(dest) && !isOurSkill(dest) && !o.force) {
      changes.push({ action: 'skip', path: dest, note: 'exists and was not installed by stretchproof (use --force)' });
      continue;
    }
    if (o.remove) {
      if (existsSync(dest)) {
        changes.push({ action: 'remove', path: dest });
        writes.push(() => rmSync(dest, { recursive: true, force: true }));
      }
      continue;
    }
    changes.push({ action: 'write', path: dest });
    writes.push(() => {
      rmSync(dest, { recursive: true, force: true });
      mkdirSync(dirname(dest), { recursive: true });
      cpSync(join(source, name), dest, { recursive: true });
    });
  }
  for (const h of hooks) {
    if (h.value === null) {
      if (existsSync(h.path)) {
        changes.push({ action: 'remove', path: h.path });
        writes.push(() => rmSync(h.path, { force: true }));
      }
      continue;
    }
    changes.push({ action: 'write', path: h.path });
    writes.push(() => {
      mkdirSync(dirname(h.path), { recursive: true });
      writeFileSync(h.path, `${JSON.stringify(h.value, null, 2)}\n`);
    });
  }
  if (!o.dryRun) for (const w of writes) w();
  return { changes, next: o.remove ? [] : nextSteps(o.agent, withGuard) };
}

function nextSteps(agent: Agent, guard: boolean): string[] {
  const common = ['Commit .agents/skills so your team gets the same skills.'];
  const byAgent: Record<string, string[]> = {
    cursor: ['Restart Cursor (or the cursor agent CLI). Ask: "use the stretchproof-fix skill".', ...(guard ? ['The guard runs from .cursor/hooks.json.'] : [])],
    copilot: ['Copilot CLI, cloud agent and VS Code agent mode read .agents/skills.', ...(guard ? ['Commit .github/hooks/stretchproof.json; VS Code hook support is in preview.'] : [])],
    gemini: ['Run /skills reload in Gemini CLI.', ...(guard ? ['Gemini asks you to trust the project hooks the first time.'] : [])],
    opencode: ['OpenCode loads .agents/skills automatically. The automatic guard is not available in OpenCode; run the scan skill after UI changes.'],
    generic: ['Any Agent Skills client that reads .agents/skills can now use stretchproof-scan and stretchproof-fix.'],
  };
  return [...(byAgent[agent] ?? []), ...common];
}
```

Wire `case 'setup':` in `run()` with `parseArgs` options `user`, `no-guard`, `remove`, `dry-run`, `force`, `project`; unknown or missing agent → `UsageError` listing `SETUP_AGENTS`; print each change as `write|remove|skip <path relative to project>` then the next steps.

- [ ] **Step 4: Run `npx vitest run test/setup.test.ts`.** Expected: PASS.
- [ ] **Step 5: `npm pack --dry-run` shows `skills/stretchproof-fix/SKILL.md` and `skills/stretchproof-fix/scripts/guard.mjs`.**
- [ ] **Step 6: Typecheck, full tests, commit** `feat: stretchproof setup installs skills and guard hooks per agent`.

### Task 7: Codex plugin manifest and marketplace, manifest tests

**Files:**
- Create: `plugin/plugin.json`, `.agents/plugins/marketplace.json`
- Create: `test/manifests.test.ts`; `test/schemas/agent-plugins-1.0.0.plugin.schema.json` (vendored, only if the published schema is fetchable; otherwise structural checks only, noted in the test)

- [ ] **Step 1: Fetch** `https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`. If it resolves, vendor it and add `ajv` as a devDependency for the schema test (dev-only; justify in the commit). If not, skip ajv.

- [ ] **Step 2: Write `plugin/plugin.json`**

```json
{
  "$schema": "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json",
  "name": "stretchproof",
  "version": "0.1.0",
  "description": "Sweep your site across every viewport width, measure the real DOM for layout breaks, and fix them at the source without breaking other widths. Includes a guard that re-checks edited pages before the agent finishes.",
  "author": { "name": "sabbirsami", "url": "https://github.com/sabbirsami" },
  "homepage": "https://github.com/sabbirsami/stretchproof",
  "repository": "https://github.com/sabbirsami/stretchproof",
  "license": "MIT",
  "keywords": ["responsive", "layout", "overflow", "mobile", "wcag", "playwright", "tailwind"],
  "extensions": {
    "com.openai": {
      "hooks": "./hooks/hooks.json",
      "interface": {
        "displayName": "stretchproof",
        "shortDescription": "Find and fix responsive layout breaks at every screen width",
        "developerName": "sabbirsami",
        "category": "Coding",
        "capabilities": [],
        "websiteURL": "https://github.com/sabbirsami/stretchproof",
        "defaultPrompt": "Use stretchproof to find and fix responsive layout bugs in this project"
      }
    }
  }
}
```

(If the vendored schema or Codex validation rejects `category: "Coding"`, use the value the schema/docs list and note it.)

- [ ] **Step 3: Write `.agents/plugins/marketplace.json`**

```json
{
  "name": "stretchproof",
  "interface": { "displayName": "stretchproof" },
  "plugins": [
    {
      "name": "stretchproof",
      "source": { "source": "local", "path": "./plugin" },
      "policy": { "installation": "AVAILABLE", "authentication": "ON_INSTALL" },
      "category": "Coding"
    }
  ]
}
```

- [ ] **Step 4: `test/manifests.test.ts`** asserts:
  - every manifest parses; `name` is `stretchproof` in `plugin/plugin.json`, `plugin/.claude-plugin/plugin.json`, both marketplaces;
  - versions in both plugin manifests equal `package.json`;
  - Claude marketplace `source` and Codex marketplace `source.path` start with `./`, stay inside the repo, and contain `plugin.json` / `.claude-plugin/plugin.json`;
  - `plugin/plugin.json` has `$schema`, no component path fields at the top level (`skills`, `hooks`, `mcpServers`, `commands`, `agents`), and `extensions["com.openai"].hooks` points at an existing file;
  - every hook command in `plugin/hooks/hooks.json` references a script that exists under `plugin/` (substitute `${CLAUDE_PLUGIN_ROOT}` → `plugin`);
  - `plugin/skills/*/SKILL.md` exist for `scan` and `fix`;
  - with the vendored schema: ajv validates `plugin/plugin.json`.
- [ ] **Step 5: Run `npx vitest run test/manifests.test.ts`; run `claude plugin validate plugin` and `claude plugin validate .`.** Expected: PASS / `✔ Validation passed` (confirms the extra root `plugin.json` does not upset Claude).
- [ ] **Step 6: Commit** `feat: Codex plugin manifest and marketplace`.

### Task 8: Version sync and clean-install package check

**Files:**
- Create: `scripts/check-versions.mjs`, `scripts/check-package.mjs`
- Modify: `package.json` scripts: `"check:versions"`, `"check:package"`, `"prepublishOnly": "npm run check:versions && npm run typecheck && npm test && npm run build"`
- Create: `CHANGELOG.md` (needed by the version check; content in Task 11)

- [ ] **Step 1: `scripts/check-versions.mjs`**

```js
#!/usr/bin/env node
// Fails when any shipped manifest, the skill metadata, CLI_RANGE or CHANGELOG disagree with package.json.
// Usage: node scripts/check-versions.mjs [vX.Y.Z]   (the optional tag must equal v<version>)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLI_RANGE, satisfies } from '../plugin/scripts/sp.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const json = (p) => JSON.parse(read(p));
const v = json('package.json').version;
const problems = [];
for (const p of ['plugin/plugin.json', 'plugin/.claude-plugin/plugin.json']) if (json(p).version !== v) problems.push(`${p} has ${json(p).version}, package.json has ${v}`);
for (const s of ['stretchproof-scan', 'stretchproof-fix']) if (!read(`skills/${s}/SKILL.md`).includes(`version: "${v}"`)) problems.push(`skills/${s} metadata is not ${v} (run npm run skills)`);
if (!satisfies(v, CLI_RANGE)) problems.push(`CLI_RANGE ${CLI_RANGE} in plugin/scripts/sp.mjs does not accept ${v}`);
if (!read('CHANGELOG.md').includes(`## [${v}]`)) problems.push(`CHANGELOG.md has no "## [${v}]" section`);
const tag = process.argv[2];
if (tag && tag !== `v${v}`) problems.push(`tag ${tag} does not match v${v}`);
if (problems.length) {
  console.error(problems.map((p) => `✖ ${p}`).join('\n'));
  process.exit(1);
}
console.log(`✓ version ${v} is consistent`);
```

- [ ] **Step 2: `scripts/check-package.mjs`** (network needed for `npm install`; run in CI and before release). Steps, each failing loudly:
  1. `npm pack --json --pack-destination <tmp>`; assert the file list contains `dist/cli.js`, `dist/detector.js`, `skills/stretchproof-scan/SKILL.md`, `skills/stretchproof-scan/scripts/sp.mjs`, `skills/stretchproof-fix/SKILL.md`, `skills/stretchproof-fix/references/fix-patterns.md`, `skills/stretchproof-fix/scripts/{sp,guard,guard-lib,guard-agents}.mjs`, `LICENSE`, `README.md`, `package.json`; and nothing under `src/`, `test/`, `bench/`, `plugin/`, `docs/`, `.stretchproof/`, `.agents/`, `.claude/`, `.github/`; unpacked size < 1 MB.
  2. Clean project: `npm init -y` in `<tmp>/app`, `npm install <tarball>`; `npx --no-install stretchproof --version` equals the version; `npx --no-install stretchproof doctor --format json` exits 0.
  3. Serve `test/fixtures/overflow-heading.html` as `/` from an in-process HTTP server, spawn (async) `npx --no-install stretchproof scan <url> --routes / --preset quick --format json --no-screenshots`; expect exit 1 and a `page-overflow` issue.
  4. `npx --no-install stretchproof setup cursor`; then `node .agents/skills/stretchproof-fix/scripts/sp.mjs --which` prints `project … compatible`.
  5. `npm install -g --prefix <tmp>/global <tarball>`; `<tmp>/global/bin/stretchproof --version` (Windows: `<tmp>/global/stretchproof.cmd`) equals the version; `sp.mjs --which` from an empty dir with that `PATH` prints `path …`.
  6. Remove temp dirs; print `✓ package OK`.
- [ ] **Step 3: Run `npm run build && npm run check:versions && npm run check:package`.** Expected: `✓` lines, exit 0.
- [ ] **Step 4: Commit** `build: version consistency and clean-install package checks`.

### Task 9: Real-platform verification

No code unless a check fails. Record each result (command, version, outcome) in a table inside `docs/AI-AGENTS.md` (Task 12). Use throwaway config homes so nothing touches the owner's real agent config.

- [ ] **Claude Code (installed, 2.1.76):** `CLAUDE_CONFIG_DIR=$(mktemp -d) claude plugin marketplace add "$PWD"` then `claude plugin install stretchproof@stretchproof` then `claude plugin list`. Expected: plugin listed and enabled. Hooks: covered by the guard process tests with Claude's stdin contract (a live model session is not run).
- [ ] **OpenCode (installed, 1.19.3):** in a temp project after `stretchproof setup opencode`, list skills with OpenCode's own debug/list command (check `opencode --help`; e.g. `opencode debug skill`). Expected: `stretchproof-scan`, `stretchproof-fix` listed. If no non-interactive listing exists, record "skills directory documented; not exercised".
- [ ] **Agent Skills validator:** `skills-ref validate skills/stretchproof-fix` (and the other three dirs) via `uvx`/`pipx` from github.com/agentskills/agentskills. **Needs owner approval (third-party download).**
- [ ] **Codex CLI:** `npx -y @openai/codex@<latest> plugin marketplace add "$PWD"` and `… plugin add stretchproof@stretchproof --json`, `… plugin list --json` with `CODEX_HOME=$(mktemp -d)`. **Needs owner approval.** If it requires login, record that and stop.
- [ ] **Copilot CLI:** `npx -y @github/copilot@<latest> plugin install ./plugin` with a temp `HOME`. **Needs owner approval.** Record whether it reads `plugin/plugin.json`.
- [ ] **Gemini CLI:** `npx -y @google/gemini-cli@<latest> skills list` in a temp project after `setup gemini`, temp `HOME`. **Needs owner approval.**
- [ ] **Cursor:** no CLI installed; record "documented, untested" for skills and hooks. The guard's Cursor I/O is covered by tests against the documented contract.
- [ ] **Commit** any fixes found, each with its own test.

## Phase 3: Repository infrastructure

### Task 10: CI, release, Dependabot, CodeQL

**Files:** `.github/workflows/ci.yml` (rewrite), `.github/workflows/release.yml`, `.github/workflows/codeql.yml`, `.github/dependabot.yml`

- [ ] **ci.yml** jobs:
  - `test`: matrix `{os: ubuntu-latest, node: [20, 22, 24]}` + `{os: [macos-latest, windows-latest], node: 22}`; `npm ci`, `npx playwright install --with-deps chromium` (no `--with-deps` off Linux), `npm run typecheck`, `npm test`.
  - `checks` (ubuntu, Node 22): `npm ci`, `node scripts/sync-skills.mjs --check`, `npm run check:versions`, `npm run build`, `node bench/run.mjs` (upload `bench/results`), `npm audit --omit=dev --audit-level=high`.
  - `package` (ubuntu + windows, Node 22): `npm ci`, playwright chromium, `npm run build`, `npm run check:package`.
  - `plugin` (ubuntu, Node 22): `npx -y @anthropic-ai/claude-code@<pinned> plugin validate plugin` and `… validate .`. Pin the version Task 9 used.
  - All actions pinned to major versions (`actions/checkout@v4`, `actions/setup-node@v4`, `actions/upload-artifact@v4`); `permissions: contents: read`; `concurrency` cancels superseded PR runs.
- [ ] **release.yml** (on `push: tags: ['v*']`): job `verify` = `npm ci`, playwright, `node scripts/check-versions.mjs ${{ github.ref_name }}`, typecheck, test, build, `npm run check:package`, `npm pack`; extract the `## [x.y.z]` section of CHANGELOG.md into `notes.md` with a small `awk`; `gh release create "$TAG" *.tgz --draft --title "$TAG" --notes-file notes.md` (`permissions: contents: write`). Job `publish-npm`: `needs: verify`, `if: vars.NPM_PUBLISH == 'true'`, `environment: npm`, `permissions: id-token: write, contents: read`, Node 22 with `registry-url: https://registry.npmjs.org`, `npm ci && npm run build && npm publish --provenance --access public`. A header comment explains that nothing reaches npm until the owner configures trusted publishing and sets the variable.
- [ ] **codeql.yml**: `github/codeql-action` v3 `init`/`analyze`, `languages: javascript-typescript`, on push to `main`, PRs, weekly schedule; `permissions: security-events: write`.
- [ ] **dependabot.yml**: `npm` and `github-actions`, weekly, `open-pull-requests-limit: 5`, group `playwright` (`playwright*`) and dev tooling (`typescript`, `vitest`, `esbuild`, `@types/*`).
- [ ] Validate YAML locally (`node -e` parse with a tiny YAML check is not available dependency-free → use `npx -y yaml-lint` only with approval, otherwise review by eye and rely on GitHub on first push). Commit `ci: cross-platform matrix, package and plugin checks, release, CodeQL, Dependabot`.

### Task 11: Community files and templates

**Files:** `CHANGELOG.md`, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `SUPPORT.md`, `.github/ISSUE_TEMPLATE/{bug_report.yml,false_positive.yml,missed_bug.yml,feature_request.yml,config.yml}`, `.github/PULL_REQUEST_TEMPLATE.md`

- [ ] **CHANGELOG.md**: Keep a Changelog format, SemVer statement; `## [Unreleased]`; `## [0.1.0] - unreleased` summarising v1 (engine, ten rules, reporters, baseline/accept/diff/checkpoint, Claude plugin, guard, benchmark) and this plan (multi-agent skills, Codex plugin, setup, doctor, hardening). Date filled at release.
- [ ] **SECURITY.md**: supported versions (latest 0.x); report via GitHub private vulnerability reporting (Security tab → "Report a vulnerability"), plus the owner's chosen contact (ask); response targets; scope (CLI, plugin hooks, setup writes, checkpoint restore); link to `docs/SECURITY.md` for the security model.
- [ ] **CODE_OF_CONDUCT.md**: Contributor Covenant 2.1 text with the owner's chosen enforcement contact (ask; no personal email without approval).
- [ ] **SUPPORT.md**: where to ask (Discussions/issues), what to include (`stretchproof doctor --format json`, `--version`, OS, agent), link to TROUBLESHOOTING.
- [ ] **Issue forms**: bug (version, OS, Node, agent, command, output, `doctor` output); false positive and missed bug (minimal HTML page, width, expected vs actual, rule id) — these feed fixtures/bench per CONTRIBUTING; feature request; `config.yml` with `blank_issues_enabled: false` and a link to SECURITY for vulnerabilities.
- [ ] **PR template**: summary, linked issue, checklist (`npm run typecheck && npm test`, `npm run bench` when rules/runner change, fixtures for rule changes, `npm run skills` after skill edits, docs/CHANGELOG updated, no design-changing auto-fix introduced).
- [ ] Commit `docs: changelog, security policy, code of conduct, support, issue and PR templates`.

### Task 12: Documentation set

Each guide owns one topic; others link to it instead of repeating. Facts come from code (`HELP` text, `Config`, rules.md, tests), not memory.

- [ ] `git mv docs/ci.md docs/CI.md`, `git mv CONTRIBUTING.md docs/CONTRIBUTING.md`; update links (README, CONTRIBUTING, rules.md, examples, plugin skills references). Keep `docs/rules.md`, `docs/research/`, `docs/plans/` as they are.
- [ ] **docs/INSTALLATION.md**: requirements (Node 20+, 22+ recommended; Chromium via Playwright); npm (`npm i -D stretchproof`, `npx playwright install chromium`), npx, global; per-agent install **and removal** commands (Claude `/plugin marketplace add|remove`, `/plugin install|uninstall`; Codex `codex plugin marketplace add|remove`, `codex plugin add|remove`; Cursor/Copilot/Gemini/OpenCode/generic `npx stretchproof setup <agent>` and `--remove`; `gemini skills install … --path skills/stretchproof-fix` alternative; `copilot plugin install sabbirsami/stretchproof:plugin` marked per Task 9 result); pre-release note: until npm publish, use `npm pack` / `npm link` / `STRETCHPROOF_BIN`; verify with `stretchproof doctor`.
- [ ] **docs/USAGE.md**: workflows — first scan, reading output (ranges, breakpoints, `(+N)`, `xN`, ids), fix with an agent, the guard, re-check `--only`, diff, baseline/accept, logged-in pages, monorepos (`--project`), reports for clients.
- [ ] **docs/CONFIGURATION.md**: every `Config` key with type, default, example; presets and width planning; precedence (flags > config > last run state); env vars (`STRETCHPROOF_BIN`, `STRETCHPROOF_NO_INSTALL`, `STRETCHPROOF_GUARD`, `STRETCHPROOF_GUARD_ALLOW_REMOTE`); files written (`.stretchproof/`, baseline, accepted).
- [ ] **docs/CLI-REFERENCE.md**: every command and flag from `HELP` (scan, routes, diff, baseline, accept, checkpoint, doctor, setup), exit codes, JSON schema v1 summary.
- [ ] **docs/ARCHITECTURE.md**: the v1 mermaid flow (scan pipeline), module map (CONTRIBUTING table moves here, CONTRIBUTING links to it), shared core vs integrations diagram (CLI ← sp.mjs ← skills/plugins/hooks; guard adapters), determinism, identity, why skills are generated.
- [ ] **docs/AI-AGENTS.md**: compatibility table with three levels — **Native plugin**, **Agent Skills + hooks via setup**, **Agent Skills only**, plus **CLI only** — columns: skills, automatic guard, install, remove, tested how (Task 9 table); per-agent sections with exact commands, what the guard does there, trust prompts, caveats (Codex `/hooks` trust; Copilot VS Code hooks preview; Gemini consumer users on Antigravity; OpenCode no guard; Cursor untested); how skills find the CLI.
- [ ] **docs/TROUBLESHOOTING.md**: Chromium missing / Linux deps; `doctor`; no URL; server unreachable; guard silent (no known URL, remote URL, CLI not resolvable without download, `STRETCHPROOF_GUARD=off`, cap of 2 blocks); incompatible CLI version; Windows notes; flaky results (third-party widgets → `ignore`, fonts in CI); skills not showing (name/dir mismatch, reload commands per agent).
- [ ] **docs/SECURITY.md** (security model): what stretchproof reads/writes (state dir, reports, checkpoints, setup targets), what it executes (Chromium, git ls-files, the resolved CLI; no shell except the documented Windows fallback), network (only the URL you scan; guard local-only), hooks and their trust prompts per agent, safe vs design-changing fixes, rollback guarantees and limits (checkpoints are per-file copies, not git), secrets (`storageState` cookies; screenshots of logged-in pages in reports; `.stretchproof/` self-gitignores), no telemetry; audit findings and fixes from this plan.
- [ ] **docs/CI.md**: existing content, plus `--preset quick` PR / `standard` nightly example, baseline workflow, and a note on pinning `stretchproof@^0.1`.
- [ ] **docs/CONTRIBUTING.md**: existing content + generated-skills rule, version bump steps (`npm version`, `npm run skills`, CHANGELOG, `check:versions`), release steps, links to ARCHITECTURE.
- [ ] Link check: a small test or script that every relative link in `*.md`, `docs/*.md` resolves (add to `test/manifests.test.ts` as `docs links resolve`).
- [ ] Commit `docs: installation, usage, configuration, architecture, agents, CLI reference, troubleshooting, security model`.

### Task 13: README

- [ ] Generate real examples: `npm run build`, serve `bench/site`, run `node dist/cli.js scan <url> --routes /landing.html --preset standard` and capture the terminal output verbatim; copy one annotated screenshot from `.stretchproof/last/screenshots/` to `docs/assets/example-overflow.jpg` and an HTML report excerpt screenshot if useful. (Assets are not in the npm package.)
- [ ] Rewrite `README.md`, keeping every accurate section from the current one (rule table, how it works, accuracy numbers from the latest bench run, limitations, comparison table, impeccable note). Structure: title + tagline "Your website shouldn't break, however far you stretch it." + badges (CI, license MIT, Node ≥20; npm badge commented until published); the problem; what makes it different; features; quick start (CLI and one agent line); agent compatibility table (summary, links to AI-AGENTS); example output + screenshot; scan and fix examples; the guard; configuration snippet → CONFIGURATION; frameworks (file routes: Next.js app/pages, SvelteKit, Astro, static HTML; source hints: React, Vue, Svelte, Astro; Tailwind v3/v4 breakpoint names; works on any site Chromium can load) and breakpoints (presets, breakpoint pairs); safety and rollback; CI → CI.md; limitations; roadmap (WebKit/Firefox, OpenCode guard plugin, Cursor plugin, Gemini/Antigravity extension, SARIF, MCP server, text zoom/spacing modes, binary-search boundaries); contributing, security, license. Status line updated to "pre-release (0.1): not yet published to npm".
- [ ] Commit `docs: README for the multi-agent release`.

### Task 14: Final verification, review, repository preparation

- [ ] Update `AGENTS.md`: skills are generated (`npm run skills`), versions must stay in sync (`npm run check:versions`), guard scripts are copied into skills.
- [ ] Run, and paste results into the hand-off: `npm run typecheck`, `npm test`, `npm run bench`, `node scripts/sync-skills.mjs --check`, `npm run check:versions`, `npm run check:package`, `claude plugin validate plugin`, `claude plugin validate .`, determinism (three bench scans, JSON identical without timings).
- [ ] Code review of the whole branch diff (code-review skill), fix findings with tests.
- [ ] `git remote add origin https://github.com/sabbirsami/stretchproof.git` (local only); `git ls-remote origin` to re-confirm the remote is still empty. **Do not push.**
- [ ] Hand-off report: architecture changes, docs list, compatibility levels, install commands, test results, security findings, limitations, `git log --oneline` of new commits, owner's pre-release steps (review, approve push, enable private vulnerability reporting, set CoC contact, configure npm trusted publishing + `npm` environment + `NPM_PUBLISH`, publish 0.1.0, then verify `npx stretchproof@0.1.0` and the plugin installs against the real registry, uncomment npm badge).

---

## Requirements added by this plan

- R27. stretchproof skills install natively in Claude Code and Codex as plugins, and in Cursor, Copilot, Gemini CLI, OpenCode and other Agent Skills clients as skills (Tasks 5–7).
- R28. The automatic guard runs where a platform documents a hook that can make the agent continue: Claude Code, Codex, Cursor, Copilot, Gemini CLI (Tasks 4, 6). Elsewhere the docs say it does not.
- R29. One command installs and removes an integration without hand-editing config (Task 6).
- R30. Missing dependencies, bad config and version mismatches produce actionable messages (Tasks 2, 3).
- R31. Every release is verifiable: versions consistent, package contents checked, clean-install scan passes, release notes from CHANGELOG, npm publish gated (Tasks 8, 10).
- R32. A skipped checkpoint is never silent: the CLI reports every file changed during a fix session without a checkpoint saved first, and on OpenCode the edit is refused before it happens (KTD34).
