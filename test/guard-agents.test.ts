import { describe, expect, test } from 'vitest';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-ignore - plain ESM
import { formatOutput, guardDataDir, normalizeInput, parseArgs, scanHint } from '../plugin/scripts/guard-agents.mjs';
// @ts-ignore - plain ESM
import { isLocalUrl, onStop } from '../plugin/scripts/guard-lib.mjs';

const block = { decision: 'block', reason: 'stretchproof: 1 new issue' };

describe('inputs', () => {
  test('claude and codex send snake_case', () => {
    expect(normalizeInput('codex', { session_id: 's', cwd: '/p' }, {}, '/x')).toEqual({ sessionId: 's', projectDir: '/p' });
  });
  test('CLAUDE_PROJECT_DIR wins over cwd', () => {
    expect(normalizeInput('claude', { session_id: 's', cwd: '/sub' }, { CLAUDE_PROJECT_DIR: '/root' }, '/x')).toEqual({ sessionId: 's', projectDir: '/root' });
  });
  test('copilot agentStop sends camelCase', () => {
    expect(normalizeInput('copilot', { sessionId: 'c', cwd: '/p' }, {}, '/x')).toEqual({ sessionId: 'c', projectDir: '/p' });
  });
  test('cursor sends conversation id and workspace roots', () => {
    expect(normalizeInput('cursor', { conversation_id: 'k', workspace_roots: ['/w'] }, {}, '/x')).toEqual({ sessionId: 'k', projectDir: '/w' });
  });
  test('cursor sessionStart and stop map to the same session', () => {
    // sessionStart carries its own session_id plus the common conversation_id; stop has only conversation_id.
    const start = normalizeInput('cursor', { session_id: 'sess-1', conversation_id: 'conv-1', workspace_roots: ['/w'] }, {}, '/x');
    const stop = normalizeInput('cursor', { conversation_id: 'conv-1', status: 'completed', loop_count: 0, workspace_roots: ['/w'] }, {}, '/x');
    expect(start.sessionId).toBe(stop.sessionId);
  });
  test('cursor prefers CURSOR_PROJECT_DIR', () => {
    expect(normalizeInput('cursor', { conversation_id: 'k', workspace_roots: ['/w'] }, { CURSOR_PROJECT_DIR: '/root' }, '/x').projectDir).toBe('/root');
  });
  test('copilot sessionStart and agentStop map to the same session', () => {
    const start = normalizeInput('copilot', { sessionId: 'c1', cwd: '/p', source: 'startup' }, {}, '/x');
    const stop = normalizeInput('copilot', { sessionId: 'c1', cwd: '/p', stopReason: 'end_turn', stop_hook_active: false }, {}, '/x');
    expect(start).toEqual(stop);
  });
  test('gemini reads session_id from the common hook input', () => {
    expect(normalizeInput('gemini', { session_id: 'g2', hook_event_name: 'AfterAgent' }, { GEMINI_PROJECT_DIR: '/g' }, '/x')).toEqual({ sessionId: 'g2', projectDir: '/g' });
  });
  test('gemini uses its env vars', () => {
    expect(normalizeInput('gemini', {}, { GEMINI_PROJECT_DIR: '/g', GEMINI_SESSION_ID: 'g1' }, '/x')).toEqual({ sessionId: 'g1', projectDir: '/g' });
  });
  test('falls back to the process cwd and a default session', () => {
    expect(normalizeInput('claude', {}, {}, '/x')).toEqual({ sessionId: 'default', projectDir: '/x' });
  });
});

describe('outputs', () => {
  test.each(['claude', 'codex', 'copilot', 'gemini'])('%s blocks with decision/reason', (agent) => {
    expect(JSON.parse(formatOutput(agent, block) ?? 'null')).toEqual(block);
  });
  test('cursor continues with followup_message', () => {
    expect(JSON.parse(formatOutput('cursor', block) ?? 'null')).toEqual({ followup_message: block.reason });
  });
  test('notes go only to agents with a message field', () => {
    const note = { systemMessage: 'idle' };
    expect(JSON.parse(formatOutput('claude', note) ?? 'null')).toEqual(note);
    expect(JSON.parse(formatOutput('codex', note) ?? 'null')).toEqual(note);
    expect(JSON.parse(formatOutput('gemini', note) ?? 'null')).toEqual(note);
    expect(formatOutput('cursor', note)).toBeNull();
    expect(formatOutput('copilot', note)).toBeNull();
    expect(formatOutput('claude', null)).toBeNull();
  });
  test('scan hints name the right command per agent', () => {
    // Codex runs the plugin's shared hooks.json, which passes no --agent, so the default hint must
    // make sense in both Claude Code and Codex.
    expect(scanHint('claude')).toBe('the stretchproof scan skill (/stretchproof:scan in Claude Code)');
    expect(scanHint('codex')).toBe(scanHint('claude'));
    expect(scanHint('cursor')).toBe('the stretchproof-scan skill');
  });
});

test('args', () => {
  expect(parseArgs(['session-start', '--agent', 'cursor', '--detach'])).toMatchObject({ mode: 'session-start', agent: 'cursor', detach: true });
  expect(parseArgs(['stop'])).toMatchObject({ mode: 'stop', agent: 'claude', detach: false });
  expect(parseArgs(['baseline', '--agent', 'gemini', '--session', 's', '--project', '/p'])).toMatchObject({ session: 's', project: '/p' });
  expect(() => parseArgs(['stop', '--agent', 'nope'])).toThrow(/--agent/);
  expect(() => parseArgs(['explode'])).toThrow(/mode/);
});

test.skipIf(process.platform === 'win32')('fallback data dir is private to the user', () => {
  const dir = guardDataDir({}, `t${Date.now()}`);
  expect(statSync(join(dir, '..')).mode & 0o077).toBe(0);
  expect(guardDataDir({ CLAUDE_PLUGIN_DATA: mkdtempSync(join(tmpdir(), 'pd-')) }, 'claude')).toMatch(/pd-/);
});

// /tmp is shared on Linux: another user can create our predictable folder first, or plant a symlink.
test.skipIf(process.platform === 'win32')('fallback data dir refuses a planted symlink and tightens a loose folder', () => {
  const uid = process.getuid!();
  const planted = mkdtempSync(join(tmpdir(), 'sp-planted-'));
  const elsewhere = mkdtempSync(join(tmpdir(), 'sp-target-'));
  symlinkSync(elsewhere, join(planted, `stretchproof-guard-${uid}`));
  expect(() => guardDataDir({}, 'claude', planted)).toThrow(/not a private directory/);
  expect(readdirSync(elsewhere)).toEqual([]);

  const loose = mkdtempSync(join(tmpdir(), 'sp-loose-'));
  mkdirSync(join(loose, `stretchproof-guard-${uid}`), { mode: 0o777 });
  chmodSync(join(loose, `stretchproof-guard-${uid}`), 0o777);
  const dir = guardDataDir({}, 'claude', loose);
  expect(statSync(join(dir, '..')).mode & 0o077).toBe(0);
  expect(statSync(dir).mode & 0o077).toBe(0);
});

test.each([
  ['http://localhost:3000', true],
  ['http://127.0.0.1:5173', true],
  ['http://[::1]:8080', true],
  ['http://app.localhost', true],
  ['http://192.168.1.20:3000', true],
  ['http://10.0.0.5', true],
  ['http://172.20.0.2', true],
  ['http://0.0.0.0:3000', true],
  ['https://example.com', false],
  ['http://172.32.0.1', false],
  ['http://localhost.evil.com', false],
  ['http://LOCALHOST.:3000', true],
  ['http://[::ffff:127.0.0.1]:3000', true],
  ['http://[::ffff:192.168.0.4]', true],
  ['http://[::ffff:8.8.8.8]', false],
  ['http://[fd12:3456::1]', true],
  ['http://[2001:db8::1]', false],
  ['http://[fe80::1]', false],
  ['http://169.254.169.254', false],
  ['http://2130706433', true],
  ['http://0x7f.1', true],
  ['http://127.0.0.1.nip.io', false],
  ['ftp://localhost', false],
  ['file:///etc/passwd', false],
  ['not a url', false],
])('isLocalUrl(%s) = %s', (u, ok) => expect(isLocalUrl(u)).toBe(ok));

describe('remote servers', () => {
  const dir = () => {
    const d = mkdtempSync(join(tmpdir(), 'sp-remote-'));
    writeFileSync(join(d, 'stretchproof.config.json'), JSON.stringify({ baseUrl: 'https://example.com' }));
    return d;
  };
  const deps = (projectDir: string, over = {}) => ({
    now: 2_000_000,
    projectDir,
    state: { startedAt: 1_000_000, blocks: 0, baseline: {}, routes: [] },
    changed: ['app/page.tsx'],
    reachable: async () => true,
    scan: async () => {
      throw new Error('must not scan a remote URL');
    },
    ...over,
  });
  test('are skipped with a one-time note', async () => {
    const d = dir();
    const first = await onStop({}, deps(d));
    expect(first.output?.systemMessage).toMatch(/only checks local dev servers.*STRETCHPROOF_GUARD_ALLOW_REMOTE=1/);
    const second = await onStop({}, deps(d, { state: first.state }));
    expect(second.output).toBeNull();
  });
  test('are scanned when allowed by env', async () => {
    const r = await onStop({}, deps(dir(), { allowRemote: true, scan: async () => ({ routes: [{ route: '/' }], issues: [] }) }));
    expect(r.output).toBeNull();
    expect(r.state.lastCheckAt).toBe(2_000_000);
  });
});
