// Live check of the guard in real Codex CLI, GitHub Copilot CLI and Gemini CLI binaries, with no
// account: each agent talks to a local scripted model (test/helpers/scripted-model.ts) through its own
// documented provider override, in a throwaway HOME. The model edits index.html so a paragraph
// overflows phones, then says it is done. Passing proves what unit tests cannot: that the agent loads
// stretchproof's hooks, runs the session-start baseline and the stop check, honours the block, and
// hands the guard's reason back to the model; and that the turn then ends quietly once it is fixed.
//
// Opt-in, because it needs the agent CLIs installed:
//   STRETCHPROOF_LIVE_AGENTS=codex,copilot,gemini npx vitest run test/agents-live.test.ts
// Provider overrides: Codex `model_providers` (Responses API), Copilot `COPILOT_PROVIDER_BASE_URL` with
// `COPILOT_OFFLINE`, Gemini `GOOGLE_GEMINI_BASE_URL`. Codex hooks need trust; this test passes
// `--dangerously-bypass-hook-trust`, the flag Codex provides for automation (the interactive trust
// prompt was checked by hand, see docs/VERIFICATION.md). Last run: Codex 0.172.0, Copilot CLI 1.0.117,
// Gemini CLI 0.71.1, macOS, 2026-11-29.
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';
import { buildCli } from '../scripts/build.mjs';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';
import { historyText, scriptedModel, type Step } from './helpers/scripted-model.ts';
import { serveDir, type StaticServer } from './helpers/server.ts';

const wanted = (process.env.STRETCHPROOF_LIVE_AGENTS ?? '').split(',').map((s) => s.trim());
const version = (cmd: string) => {
  try {
    return execFileSync(cmd, ['--version'], { encoding: 'utf8', timeout: 30_000 }).trim();
  } catch {
    return null;
  }
};
const AGENTS = (['codex', 'copilot', 'gemini'] as const).filter((a) => wanted.includes(a) || wanted.includes('all'));
const installed = Object.fromEntries(AGENTS.map((a) => [a, version(a)]));

// Playwright looks for browsers under HOME, which each agent run replaces: pin the real location.
const browsers = (() => {
  const exe = chromium.executablePath();
  const i = exe.indexOf('ms-playwright');
  return i >= 0 ? exe.slice(0, i + 'ms-playwright'.length) : dirname(dirname(exe));
})();

const H1 = '    <h1>A page with no layout problems</h1>';
const PROMO = '    <p style="white-space: nowrap">Free shipping on every order placed before the end of the month, no code needed.</p>';
const BLOCK = 'stretchproof: your edits introduced 1 responsive layout issue';

/** The scripted turn, in each agent's own edit tool. */
function steps(agent: string, file: string): Step[] {
  const edit = (from: string, to: string): Step =>
    agent === 'copilot' ? { tool: 'edit', args: { path: file, old_str: from, new_str: to } }
    : agent === 'gemini' ? { tool: 'replace', args: { file_path: file, old_string: from, new_string: to, instruction: 'scripted edit' } }
    : { tool: 'apply_patch', custom: true, input: `*** Begin Patch\n*** Update File: ${file}\n@@\n${from.split('\n').map((l) => `-${l}`).join('\n')}\n${to.split('\n').map((l) => `+${l}`).join('\n')}\n*** End Patch` };
  return [
    edit(H1, `${H1}\n${PROMO}`),
    { text: 'Added the promo paragraph.' },
    edit(`${H1}\n${PROMO}`, `${H1}\n${PROMO.replace(' style="white-space: nowrap"', '')}`),
    { text: 'Fixed: the paragraph wraps now.' },
    { text: 'UNEXPECTED: the agent continued after a clean check.' },
  ];
}

let root = '';
let built = false;
beforeAll(async () => {
  if (!AGENTS.some((a) => installed[a])) return;
  await buildCli();
  built = true;
  root = mkdtempSync(join(tmpdir(), 'sp-agents-live-'));
}, 120_000);
afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

if (!AGENTS.length) test.skip('set STRETCHPROOF_LIVE_AGENTS=codex,copilot,gemini to run the live agent checks', () => {});

describe.each(AGENTS)('%s', (agent) => {
  let site: StaticServer;
  let project = '';
  let home = '';

  beforeAll(async () => {
    if (!installed[agent] || !built) return;
    project = join(root, agent, 'project');
    home = join(root, agent, 'home');
    mkdirSync(home, { recursive: true });
    cpSync(join(process.cwd(), 'examples/live-check'), project, { recursive: true });
    // The project's own install of the CLI, as the guard requires (it never downloads one).
    mkdirSync(join(project, 'node_modules'), { recursive: true });
    symlinkSync(process.cwd(), join(project, 'node_modules', 'stretchproof'), 'dir');
    writeFileSync(join(project, '.gitignore'), 'node_modules/\n');
    site = await serveDir(project);
    writeFileSync(join(project, 'stretchproof.config.json'), JSON.stringify({ baseUrl: site.url, routes: ['/', '/pricing.html'] }));
    if (agent !== 'codex') expect(await run(['setup', agent], captureIo(project))).toBe(0);
    else {
      const env = { ...process.env, HOME: home, CODEX_HOME: join(home, '.codex') };
      mkdirSync(env.CODEX_HOME, { recursive: true });
      execFileSync('codex', ['plugin', 'marketplace', 'add', process.cwd()], { env, encoding: 'utf8' });
      execFileSync('codex', ['plugin', 'add', 'stretchproof@stretchproof'], { env, encoding: 'utf8' });
    }
    execFileSync('git', ['init', '-q'], { cwd: project });
    execFileSync('git', ['add', '-A'], { cwd: project });
    execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'start'], { cwd: project });
  }, 120_000);
  afterAll(async () => {
    await site?.close();
  });

  /** Run one agent turn against a scripted model; returns the model's record and the agent's output. */
  async function turn(script: Step[], prompt: string, { sandbox = 'workspace-write' } = {}) {
    execFileSync('git', ['checkout', '--', '.'], { cwd: project });
    execFileSync('git', ['clean', '-fdq', '-e', 'node_modules'], { cwd: project });
    const model = await scriptedModel(script);
    const env: Record<string, string> = { PATH: process.env.PATH!, HOME: home, PLAYWRIGHT_BROWSERS_PATH: browsers, TMPDIR: tmpdir() };
    let cmd: string;
    let args: string[];
    if (agent === 'copilot') {
      Object.assign(env, { COPILOT_HOME: join(home, '.copilot'), COPILOT_OFFLINE: 'true', COPILOT_PROVIDER_BASE_URL: `${model.url}/v1`, COPILOT_MODEL: 'scripted', COPILOT_ALLOW_ALL: 'true', COPILOT_AUTO_UPDATE: 'false' });
      [cmd, args] = ['copilot', ['-p', prompt, '--allow-all']];
    } else if (agent === 'gemini') {
      mkdirSync(join(home, '.gemini'), { recursive: true });
      writeFileSync(join(home, '.gemini', 'settings.json'), JSON.stringify({ security: { auth: { selectedType: 'gemini-api-key' } } }));
      writeFileSync(join(home, '.gemini', 'trustedFolders.json'), JSON.stringify({ [project]: 'TRUST_FOLDER' }));
      Object.assign(env, { GEMINI_API_KEY: 'scripted', GOOGLE_GEMINI_BASE_URL: model.url });
      [cmd, args] = ['gemini', ['-p', prompt, '--approval-mode', 'yolo', '-m', 'gemini-2.5-flash']];
    } else {
      env.CODEX_HOME = join(home, '.codex');
      // gpt-5.5 is a catalogue model that gets the classic exec_command/apply_patch tools.
      const provider = `model_providers.scripted={name="scripted",base_url="${model.url}/v1",wire_api="responses"}`;
      [cmd, args] = ['codex', ['exec', '--trust', '--dangerously-bypass-hook-trust', '-s', sandbox, '-c', 'model_provider="scripted"', '-c', provider, '-c', 'model="gpt-5.5"', prompt]];
    }
    let output = '';
    const code = await new Promise<number>((resolve) => {
      const child = spawn(cmd, args, { cwd: project, env, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout.on('data', (d) => (output += d));
      child.stderr.on('data', (d) => (output += d));
      const timer = setTimeout(() => child.kill('SIGKILL'), 240_000);
      child.on('exit', (c) => (clearTimeout(timer), resolve(c ?? -1)));
    });
    await model.close();
    return { model, code, context: `${agent} ${installed[agent]} exit ${code}\n${output.slice(-3000)}` };
  }

  test.skipIf(!installed[agent])('the guard blocks a new overflow, the agent fixes it, and the turn ends quietly', async () => {
    const { model, code, context } = await turn(steps(agent, join(project, 'index.html')), 'Add a promo paragraph to index.html.');
    expect(code, context).toBe(0);
    // The stop hook blocked, and the agent sent the guard's reason back to the model.
    const continued = historyText(model.at(2));
    expect(continued, context).toContain(BLOCK);
    expect(continued).toMatch(/page-overflow on \/ at/);
    // /pricing.html's known error was in the session baseline, so it is not blamed on this edit.
    expect(continued).not.toMatch(/issue:[^"]*pricing\.html/);
    // After the fix the check passed and the turn ended: no further model request.
    expect(model.at(4), context).toBeUndefined();
    expect(readFileSync(join(project, 'index.html'), 'utf8')).not.toContain('nowrap');
  }, 300_000);

  // The fix skill's loop, run through the agent's own shell and edit tools. Gemini CLI 0.71.1 refused
  // the re-scans here while the agent report still printed the URL. Codex's macOS sandbox cannot start
  // Chromium, so its commands run with danger-full-access (a user approves them interactively instead).
  test.skipIf(!installed[agent])('the fix skill checkpoints, fixes, verifies and ends its session through the agent', async () => {
    const skill = agent === 'codex' ? join(home, '.codex/plugins/cache/stretchproof/stretchproof', '0.1.0', 'skills/fix') : join(project, '.agents/skills/stretchproof-fix');
    const SP = `node "${skill}/scripts/sp.mjs"`;
    const url = JSON.parse(readFileSync(join(project, 'stretchproof.config.json'), 'utf8')).baseUrl;
    const sh = (command: string): Step =>
      agent === 'copilot' ? { tool: 'bash', args: { command, description: 'stretchproof' } }
      : agent === 'gemini' ? { tool: 'run_shell_command', args: { command, description: 'stretchproof' } }
      : { tool: 'exec_command', args: { cmd: command, workdir: project } };
    const load: Step = agent === 'copilot' ? { tool: 'skill', args: { skill: 'stretchproof-fix' } } : agent === 'gemini' ? { tool: 'activate_skill', args: { name: 'stretchproof-fix' } } : sh(`cat "${skill}/SKILL.md"`);
    const edits = steps(agent, join(project, 'pricing.html'));
    const wrap = (from: string, to: string): Step => {
      const e = JSON.parse(JSON.stringify(edits[0])) as Step & { args?: any; input?: string };
      if (agent === 'copilot') Object.assign(e.args, { old_str: from, new_str: to });
      else if (agent === 'gemini') Object.assign(e.args, { old_string: from, new_string: to });
      else e.input = `*** Begin Patch\n*** Update File: ${join(project, 'pricing.html')}\n@@\n-${from}\n+${to.split('\n').join('\n+')}\n*** End Patch`;
      return e;
    };
    const script: Step[] = [
      load,
      // The fix skill's commands as written: measure with --fail-on none, re-scan with no URL or routes.
      sh(`${SP} scan ${url} --format agent --fail-on none --routes /,/pricing.html`),
      sh(`${SP} checkpoint start`),
      sh(`${SP} checkpoint save fix-1 pricing.html`),
      wrap('    <table class="plans">', '    <div style="overflow-x: auto; max-width: 100%">\n    <table class="plans">'),
      wrap('    </table>', '    </table>\n    </div>'),
      sh(`${SP} scan --only 7e9389d7ea46 --from .stretchproof/before.json; echo "exit=$?"`),
      sh(`${SP} scan --format agent --fail-on none`),
      sh(`${SP} diff .stretchproof/before.json .stretchproof/last/result.json`),
      sh(`${SP} checkpoint clear`),
      { text: 'Fixed page-overflow on /pricing.html.' },
      { text: 'UNEXPECTED: the agent continued after the fix.' },
    ];
    const { model, code, context } = await turn(script, 'Use the stretchproof fix skill.', { sandbox: 'danger-full-access' });
    expect(code, context).toBe(0);
    const history = historyText(model.at(10));
    expect(history, context).not.toMatch(/denied by policy/);
    expect(history, context).toContain('id=7e9389d7ea46');
    expect(history).toContain('checkpoint fix-1: saved 1 file(s)');
    expect(history).toMatch(/FIXED page-overflow id=7e9389d7ea46[^"]*?exit=0/);
    expect(history).toContain('fixed 1 · new 0');
    expect(history).toContain('every changed file was checkpointed before it was edited');
    expect(model.at(11), context).toBeUndefined();
  }, 300_000);
});
