import { describe, expect, test } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { restoreCheckpoint, saveCheckpoint } from '../src/baseline/checkpoint.ts';
import { diffResults } from '../src/baseline/diff.ts';
import { run } from '../src/cli/index.ts';
import type { Issue, ScanResult } from '../src/types.ts';
import { captureIo } from './helpers/io.ts';

const issue = (over: Partial<Issue>): Issue => ({
  fingerprint: 'f1',
  groupKey: 'g1',
  rule: 'page-overflow',
  severity: 'error',
  route: '/',
  message: 'm',
  selector: 's',
  structural: 'main>div1',
  domPath: '',
  tag: 'div',
  classes: [],
  text: 'Fresh produce',
  ranges: [[320, 400]],
  widths: [320],
  worstWidth: 320,
  evidence: {},
  hints: [],
  source: [],
  ...over,
});

const result = (issues: Issue[]): ScanResult => ({
  schemaVersion: 1,
  tool: { name: 'stretchproof', version: 't' },
  baseUrl: 'http://x',
  preset: 'quick',
  range: [320, 1920],
  touchThreshold: 1024,
  startedAt: '',
  durationMs: 0,
  routes: [{ route: '/', url: 'http://x/', widths: [320], flips: [], durationMs: 0 }],
  issues,
  summary: { error: 0, warn: 0, info: 0, routes: 1, widths: 1 },
});

describe('diff', () => {
  test('reports fixed, new and unchanged', () => {
    const d = diffResults(
      result([issue({ fingerprint: 'a', text: 'A text' }), issue({ fingerprint: 'b', text: 'B text' })]),
      result([issue({ fingerprint: 'b', text: 'B text' }), issue({ fingerprint: 'c', text: 'C text' })]),
    );
    expect(d.fixed.map((i) => i.fingerprint)).toEqual(['a']);
    expect(d.new.map((i) => i.fingerprint)).toEqual(['c']);
    expect(d.unchanged.map((i) => i.fingerprint)).toEqual(['b']);
  });

  test('a moved element with the same text and overlapping widths is unchanged', () => {
    const d = diffResults(result([issue({ fingerprint: 'a', structural: 'main>div1' })]), result([issue({ fingerprint: 'z', structural: 'main>section1>div1', ranges: [[360, 420]] })]));
    expect(d.new).toEqual([]);
    expect(d.fixed).toEqual([]);
  });

  test('a route that loaded before and fails after is reported as broken, not as clean', () => {
    const after = result([]);
    after.routes = [{ ...after.routes[0], error: 'net::ERR_CONNECTION_REFUSED' }];
    const d = diffResults(result([issue({})]), after);
    expect(d.fixed).toEqual([]);
    expect(d.broken).toEqual([{ route: '/', error: 'net::ERR_CONNECTION_REFUSED' }]);
    expect(diffResults(result([]), result([])).broken).toEqual([]);
  });

  test('CLI diff exits 1 and prints BROKEN for a route that stopped loading', async () => {
    const io = captureIo();
    const after = result([]);
    after.routes = [{ ...after.routes[0], error: 'HTTP 500' }];
    writeFileSync(join(io.cwd, 'b.json'), JSON.stringify(result([])));
    writeFileSync(join(io.cwd, 'a.json'), JSON.stringify(after));
    expect(await run(['diff', 'b.json', 'a.json'], io)).toBe(1);
    expect(io.stdout.join('\n')).toMatch(/BROKEN \/: HTTP 500/);
  });

  test('info notes are ignored', () => {
    const d = diffResults(result([]), result([issue({ severity: 'info' })]));
    expect(d.new).toEqual([]);
  });

  test('CLI diff exits 1 when something is new', async () => {
    const io = captureIo();
    writeFileSync(join(io.cwd, 'a.json'), JSON.stringify(result([])));
    writeFileSync(join(io.cwd, 'b.json'), JSON.stringify(result([issue({})])));
    expect(await run(['diff', 'a.json', 'b.json'], io)).toBe(1);
    expect(io.stdout[0]).toBe('fixed 0 · new 1 · unchanged 0');
    expect(await run(['diff', 'b.json', 'a.json'], captureIo(io.cwd))).toBe(0);
  });
});

describe('checkpoint', () => {
  test('save, edit, restore returns files byte-identical and removes new files', () => {
    const root = mkdtempSync(join(tmpdir(), 'sp-cp-'));
    mkdirSync(join(root, 'app'));
    writeFileSync(join(root, 'app/page.tsx'), 'original\n');
    saveCheckpoint(root, 'fix-1', ['app/page.tsx', 'app/new.css']);
    writeFileSync(join(root, 'app/page.tsx'), 'edited\n');
    writeFileSync(join(root, 'app/new.css'), 'x{}');
    restoreCheckpoint(root, 'fix-1');
    expect(readFileSync(join(root, 'app/page.tsx'), 'utf8')).toBe('original\n');
    expect(existsSync(join(root, 'app/new.css'))).toBe(false);
  });

  test('the state folder ignores itself even when a checkpoint creates it', () => {
    const root = mkdtempSync(join(tmpdir(), 'sp-cp-'));
    writeFileSync(join(root, 'a.css'), 'x{}');
    saveCheckpoint(root, 'fix-1', ['a.css']);
    expect(readFileSync(join(root, '.stretchproof/.gitignore'), 'utf8')).toBe('*\n');
  });

  test('rejects paths outside the project and unknown ids', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sp-cp-'));
    expect(() => saveCheckpoint(root, 'x', ['../etc/passwd'])).toThrow(/outside/);
    expect(await run(['checkpoint', 'restore', 'missing'], captureIo(root))).toBe(2);
  });
});

describe('identity across DOM shifts', () => {
  test('an unlabelled element whose structural path shifted matches by selector', () => {
    const d = diffResults(
      result([issue({ fingerprint: 'old', structural: 'main>article1>div1>a1', selector: 'div.social > a', text: '' })]),
      result([issue({ fingerprint: 'new', structural: 'main>article1>div2>a1', selector: 'div.social > a', text: '' })]),
    );
    expect(d.new).toEqual([]);
    expect(d.fixed).toEqual([]);
  });

  test('different selectors with no text stay different issues', () => {
    const d = diffResults(result([issue({ fingerprint: 'a', selector: 'div.x > a', text: '' })]), result([issue({ fingerprint: 'b', selector: 'div.y > a', text: '' })]));
    expect(d.new).toHaveLength(1);
  });
});
