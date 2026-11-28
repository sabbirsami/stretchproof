import { describe, expect, test } from 'vitest';
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
// @ts-ignore - plain ESM script
import { resolveCli, safeForCli, satisfies } from '../plugin/scripts/sp.mjs';

function fakePackage(dir: string, version: string) {
  mkdirSync(join(dir, 'dist'), { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'stretchproof', version }));
  writeFileSync(join(dir, 'dist/cli.js'), 'console.log(process.argv.slice(2).join(" "))');
  return join(dir, 'dist/cli.js');
}
const tmp = () => mkdtempSync(join(tmpdir(), 'sp-res-'));
const sp = join(process.cwd(), 'plugin/scripts/sp.mjs');

describe('satisfies', () => {
  test.each([
    ['0.1.0', true],
    ['0.1.9', true],
    ['0.2.0', false],
    ['1.0.0', false],
    ['0.0.9', false],
    ['0.1.0-beta.1', false],
    [undefined, false],
  ])('%s vs ^0.1 → %s', (v, ok) => expect(satisfies(v, '^0.1')).toBe(ok));
  test('caret on 1.x allows newer minors', () => {
    expect(satisfies('1.4.2', '^1.2')).toBe(true);
    expect(satisfies('1.1.9', '^1.2')).toBe(false);
    expect(satisfies('2.0.0', '^1.2')).toBe(false);
  });
});

describe('resolveCli', () => {
  const empty = { PATH: '' };
  test('STRETCHPROOF_BIN wins', () => {
    const r = resolveCli(tmp(), { ...empty, STRETCHPROOF_BIN: '/x/cli.js' });
    expect(r).toMatchObject({ cmd: process.execPath, pre: ['/x/cli.js'], via: 'STRETCHPROOF_BIN', compatible: true });
  });
  test('finds the project install from a nested directory and runs it with node', () => {
    const root = tmp();
    const entry = fakePackage(join(root, 'node_modules/stretchproof'), '0.1.3');
    mkdirSync(join(root, 'apps/web'), { recursive: true });
    const r = resolveCli(join(root, 'apps/web'), empty);
    expect(r).toMatchObject({ cmd: process.execPath, pre: [entry], via: 'project', version: '0.1.3', compatible: true });
  });
  test('flags an incompatible project version', () => {
    const root = tmp();
    fakePackage(join(root, 'node_modules/stretchproof'), '0.2.0');
    expect(resolveCli(root, empty)).toMatchObject({ via: 'project', compatible: false });
  });
  test.skipIf(process.platform === 'win32')('finds a global install on PATH (posix symlink layout)', () => {
    const prefix = tmp();
    const entry = fakePackage(join(prefix, 'lib/node_modules/stretchproof'), '0.1.0');
    mkdirSync(join(prefix, 'bin'));
    symlinkSync(entry, join(prefix, 'bin/stretchproof'));
    const r = resolveCli(tmp(), { PATH: join(prefix, 'bin') }, 'linux');
    expect(r).toMatchObject({ via: 'path', version: '0.1.0', cmd: process.execPath });
  });
  test('finds a global install on PATH (windows shim layout) without a shell', () => {
    const prefix = tmp();
    fakePackage(join(prefix, 'node_modules/stretchproof'), '0.1.0');
    writeFileSync(join(prefix, 'stretchproof.cmd'), '@echo off');
    const r = resolveCli(tmp(), { PATH: ['/nope', prefix].join(';') }, 'win32');
    expect(r).toMatchObject({ via: 'path', version: '0.1.0', cmd: process.execPath });
    expect((r as { shell?: boolean }).shell).toBeFalsy();
  });
  test('falls back to npx with the pinned range; hooks never download', () => {
    expect(resolveCli(tmp(), empty, 'linux')).toMatchObject({ cmd: 'npx', pre: ['-y', 'stretchproof@^0.1'], via: 'npx' });
    expect(resolveCli(tmp(), { ...empty, STRETCHPROOF_NO_INSTALL: '1' }, 'linux')).toMatchObject({ pre: ['--no-install', 'stretchproof@^0.1'], via: 'npx-cache' });
  });
});

describe('safeForCli', () => {
  test('anything goes when no shell parses the arguments', () => {
    expect(safeForCli({ cmd: 'npx', pre: [] }, ['http://localhost:3000/?x&calc'])).toBe(true);
  });

  test('cmd.exe metacharacters are refused when a shell runs the CLI', () => {
    const cli = { cmd: 'npx.cmd', pre: [], shell: true };
    expect(safeForCli(cli, ['scan', 'http://localhost:3000/', '--routes', '/,/about'])).toBe(true);
    for (const bad of ['http://localhost:3000/?x&calc', '/a|b', 'C:\\A&B\\site', '%PATH%', '"x', '/a^b', '/a<b', '/!x!']) {
      expect(safeForCli(cli, ['scan', bad])).toBe(false);
    }
  });

  test('the guard checks its arguments before running the CLI through a shell', () => {
    const src = readFileSync(join(process.cwd(), 'plugin/scripts/guard.mjs'), 'utf8');
    expect(src).toMatch(/if \(!safeForCli\(cli, args\)\) return null;/);
  });
});

describe('sp.mjs process', () => {
  const env = (cwd: string) => ({ ...process.env, STRETCHPROOF_BIN: '', CLAUDE_PROJECT_DIR: cwd });
  test('--which reports the resolution', () => {
    const root = tmp();
    fakePackage(join(root, 'node_modules/stretchproof'), '0.1.0');
    const r = spawnSync(process.execPath, [sp, '--which'], { cwd: root, encoding: 'utf8', env: env(root) });
    expect(r.stdout).toMatch(/^project \S+cli\.js 0\.1\.0 compatible/);
  });
  test('passes arguments through untouched and returns the exit code', () => {
    const root = tmp();
    fakePackage(join(root, 'node_modules/stretchproof'), '0.1.0');
    const r = spawnSync(process.execPath, [sp, 'scan', 'a b', '--reason', '"x" & y'], { cwd: root, encoding: 'utf8', env: env(root) });
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toBe('scan a b --reason "x" & y');
  });
  test('warns on an incompatible version but still runs it', () => {
    const root = tmp();
    fakePackage(join(root, 'node_modules/stretchproof'), '0.9.0');
    const r = spawnSync(process.execPath, [sp, '--version'], { cwd: root, encoding: 'utf8', env: env(root) });
    expect(r.stderr).toMatch(/found 0\.9\.0 .* expects \^0\.1/);
  });
});
