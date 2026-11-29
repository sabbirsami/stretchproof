import { describe, expect, test } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';

// Unreadable result and list files are user errors: one line on stderr, exit 2, never a stack trace.
const oneLine = (io: { stderr: string[] }) => {
  expect(io.stderr).toHaveLength(1);
  expect(io.stderr[0]).toMatch(/^stretchproof: /);
  expect(io.stderr.join('\n')).not.toMatch(/\n\s+at |\.ts:\d+|node:internal/);
};

const valid = JSON.stringify({ schemaVersion: 1, routes: [], issues: [] });
const bad: Array<[string, (dir: string) => string, RegExp]> = [
  ['a missing file', (d) => join(d, 'nope.json'), /nope\.json not found/],
  ['invalid JSON', (d) => (writeFileSync(join(d, 'bad.json'), '{oops'), join(d, 'bad.json')), /bad\.json is not valid JSON/],
  ['JSON null', (d) => (writeFileSync(join(d, 'null.json'), 'null'), join(d, 'null.json')), /null\.json is not a stretchproof result/],
  ['another JSON file', (d) => (writeFileSync(join(d, 'pkg.json'), '{"name":"x"}'), join(d, 'pkg.json')), /pkg\.json is not a stretchproof result/],
  ['a directory', (d) => (mkdirSync(join(d, 'dir.json')), join(d, 'dir.json')), /cannot read .*dir\.json \(EISDIR\)/],
];

describe.each(bad)('%s', (_, make, message) => {
  test('diff', async () => {
    const io = captureIo();
    const path = make(io.cwd);
    writeFileSync(join(io.cwd, 'ok.json'), valid);
    expect(await run(['diff', path, 'ok.json'], io)).toBe(2);
    oneLine(io);
    expect(io.stderr[0]).toMatch(message);
    const io2 = captureIo(io.cwd);
    expect(await run(['diff', 'ok.json', path], io2)).toBe(2);
    oneLine(io2);
  });

  test('accept --from', async () => {
    const io = captureIo();
    expect(await run(['accept', 'abc', '--reason', 'r', '--from', make(io.cwd)], io)).toBe(2);
    oneLine(io);
    expect(io.stderr[0]).toMatch(message);
  });

  test('baseline', async () => {
    const io = captureIo();
    expect(await run(['baseline', make(io.cwd)], io)).toBe(2);
    oneLine(io);
    expect(io.stderr[0]).toMatch(message);
  });
});

test('accept without a previous scan says what to do', async () => {
  const io = captureIo();
  expect(await run(['accept', 'abc', '--reason', 'r'], io)).toBe(2);
  oneLine(io);
  // The path is native: backslashes on Windows.
  expect(io.stderr[0]).toMatch(/\.stretchproof[\\/]last[\\/]result\.json not found; run stretchproof scan first$/);
});

test('accept names the file an unknown id was looked up in', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'r.json'), valid);
  expect(await run(['accept', 'abc', '--reason', 'r', '--from', 'r.json'], io)).toBe(2);
  expect(io.stderr).toEqual(['stretchproof: no issue abc in r.json']);
});

test('accept with a corrupt accepted list does not overwrite it', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'r.json'), JSON.stringify({ schemaVersion: 1, routes: [], issues: [{ fingerprint: 'abc123', rule: 'page-overflow', route: '/', ranges: [], severity: 'error', selector: 'h1' }] }));
  writeFileSync(join(io.cwd, 'stretchproof.accepted.json'), '{broken');
  expect(await run(['accept', 'abc', '--reason', 'r', '--from', 'r.json'], io)).toBe(2);
  oneLine(io);
  expect(io.stderr[0]).toMatch(/stretchproof\.accepted\.json is not valid JSON/);
  const { readFileSync } = await import('node:fs');
  expect(readFileSync(join(io.cwd, 'stretchproof.accepted.json'), 'utf8')).toBe('{broken');
});

test('routes --local-only refuses a non-local URL before launching anything', async () => {
  const io = captureIo();
  expect(await run(['routes', 'https://example.com', '--local-only'], io)).toBe(2);
  expect(io.stderr).toEqual([expect.stringMatching(/^stretchproof: --local-only: https:\/\/example\.com is not a local address/)]);
});

describe('extra arguments are refused, not ignored', () => {
  // An agent wrote `--routes / /pricing.html`; the second route used to be dropped silently.
  test.each([
    [['scan', 'http://localhost:1', '--routes', '/', '/pricing.html'], /unexpected argument "\/pricing\.html".*--routes \/,\/pricing\.html/],
    [['http://localhost:1', 'http://localhost:1/pricing.html'], /unexpected argument "http:\/\/localhost:1\/pricing\.html".*one URL/],
    [['routes', 'http://localhost:1', 'extra'], /unexpected argument "extra"/],
    [['doctor', 'http://localhost:1', 'extra'], /unexpected argument "extra"/],
  ])('%j', async (argv, message) => {
    const io = captureIo();
    expect(await run(argv as string[], io)).toBe(2);
    expect(io.stderr).toHaveLength(1);
    expect(io.stderr[0]).toMatch(message);
  });
});
