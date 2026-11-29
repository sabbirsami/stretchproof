// Live check of the OpenCode checkpoint gate against a real OpenCode binary, with no AI model:
// OpenCode talks to a local OpenAI-compatible stub that replays a fixed list of tool calls, so the
// run is deterministic and needs no account. It proves what unit tests cannot: that OpenCode loads
// .opencode/plugins/stretchproof.js, that throwing from tool.execute.before blocks the tool call,
// and that the refusal text reaches the model as the tool result.
//
// Opt-in, because it needs OpenCode installed (and, on first run, network access for OpenCode to
// fetch @ai-sdk/openai-compatible):  STRETCHPROOF_LIVE_OPENCODE=1 npx vitest run test/opencode-live.test.ts
// Last run: OpenCode 1.19.3, macOS, 2026-11-29.
import { afterAll, beforeAll, expect, test } from 'vitest';
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildCli } from '../scripts/build.mjs';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';

const opencode = (() => {
  if (!process.env.STRETCHPROOF_LIVE_OPENCODE) return null;
  try {
    return execFileSync('opencode', ['--version'], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
})();

const SP = 'node .agents/skills/stretchproof-fix/scripts/sp.mjs';
// What the stub "model" does, one step per request: the step is the number of tool results so far.
const STEPS = [
  { name: 'skill', args: { name: 'stretchproof-fix' } },
  { name: 'edit', args: { filePath: 'index.html', oldString: '<h1>', newString: '<h1 data-edited="1">' } }, // no checkpoint yet
  { name: 'bash', args: { command: `${SP} checkpoint save fix-1 index.html`, description: 'checkpoint' } },
  { name: 'edit', args: { filePath: 'index.html', oldString: '<h1>', newString: '<h1 data-edited="1">' } }, // now allowed
  { name: 'bash', args: { command: 'npm run dev', description: 'restart the server' } }, // server is up: refused
];

let dir = '';
let site: Server;
let stub: Server;
// Request body per tool step (a Map, so the step number is a key, not a property name).
const requests = new Map<number, string>();

const listen = (s: Server) => new Promise<string>((r) => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));

beforeAll(async () => {
  if (!opencode) return;
  await buildCli(); // the skill script runs the CLI from dist/ via STRETCHPROOF_BIN
  dir = mkdtempSync(join(tmpdir(), 'sp-opencode-live-'));
  cpSync(join(process.cwd(), 'examples/live-check'), dir, { recursive: true });
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['add', '-A'], { cwd: dir });
  execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'start'], { cwd: dir });
  expect(await run(['setup', 'opencode'], captureIo(dir))).toBe(0);

  site = createServer((_, res) => res.writeHead(200).end('<h1>up</h1>'));
  const siteUrl = await listen(site);
  writeFileSync(join(dir, 'stretchproof.config.json'), JSON.stringify({ baseUrl: siteUrl }));

  stub = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const parsed = JSON.parse(body || '{}');
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const chunk = (delta: object, finish: string | null = null) =>
        res.write(`data: ${JSON.stringify({ id: 'x', object: 'chat.completion.chunk', created: 0, model: 'scripted', choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
      const step = Array.isArray(parsed.tools) ? (parsed.messages ?? []).filter((m: { role: string }) => m.role === 'tool').length : -1;
      if (step >= 0) requests.set(step, body);
      const call = STEPS[step];
      if (call) {
        chunk({ role: 'assistant', tool_calls: [{ index: 0, id: `call_${step}`, type: 'function', function: { name: call.name, arguments: JSON.stringify(call.args) } }] });
        chunk({}, 'tool_calls');
      } else {
        chunk({ role: 'assistant', content: 'done' }); // the final answer, and title requests
        chunk({}, 'stop');
      }
      res.end('data: [DONE]\n\n');
    });
  });
  const stubUrl = await listen(stub);
  writeFileSync(
    join(dir, 'opencode.json'),
    // With no $schema, OpenCode 1.19.3 rewrites the file to add one and ignores the provider on that run.
    JSON.stringify({ $schema: 'https://opencode.ai/config.json', provider: { stub: { npm: '@ai-sdk/openai-compatible', name: 'Stub', options: { baseURL: `${stubUrl}/v1`, apiKey: 'x' }, models: { scripted: { name: 'Scripted', tool_call: true } } } } }),
  );
}, 60_000);

afterAll(async () => {
  await new Promise<void>((r) => (site ? site.close(() => r()) : r()));
  await new Promise<void>((r) => (stub ? stub.close(() => r()) : r()));
  if (dir) rmSync(dir, { recursive: true, force: true });
});

test.skipIf(!opencode)('OpenCode refuses an unprotected edit and a server restart while the fix skill runs', async () => {
  let output = '';
  const code = await new Promise<number>((resolve) => {
    const child = spawn('opencode', ['run', '--print-logs', '-m', 'stub/scripted', 'Use the stretchproof-fix skill.'], {
      cwd: dir,
      // A minimal environment: the test worker's variables (and its throwaway TMPDIR) made OpenCode
      // 1.19.3 lose the project's provider config, and the run should not depend on them anyway.
      env: { PATH: process.env.PATH, HOME: process.env.HOME, STRETCHPROOF_BIN: join(process.cwd(), 'dist/cli.js') },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (d) => (output += d));
    child.stderr.on('data', (d) => (output += d));
    const timer = setTimeout(() => child.kill(), 150_000);
    child.on('exit', (c) => (clearTimeout(timer), resolve(c ?? -1)));
  });
  expect(code, output).toBe(0);
  expect(requests.size).toBe(STEPS.length + 1);

  // Step 1, the edit without a checkpoint: refused, and the model was told what to run.
  expect(requests.get(2)).toContain('stretchproof: save a checkpoint before editing index.html');
  expect(requests.get(2)).toContain('checkpoint save fix-1 index.html');
  // Step 2 saved the checkpoint from the unedited file; step 3's edit then went through.
  expect(requests.get(3)).toContain('checkpoint fix-1: saved 1 file(s)');
  expect(readFileSync(join(dir, '.stretchproof/checkpoints/fix-1/files/index.html'), 'utf8')).not.toContain('data-edited');
  expect(readFileSync(join(dir, 'index.html'), 'utf8')).toContain('<h1 data-edited="1">');
  // Step 4, `npm run dev` while the server answers: refused.
  expect(requests.get(5)).toContain('is already running. The stretchproof-fix skill uses the running server as it is');
  expect(existsSync(join(dir, '.opencode/plugins/stretchproof.js'))).toBe(true);
}, 180_000);
