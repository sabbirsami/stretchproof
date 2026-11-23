import { describe, expect, test } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { insideProject, restoreCheckpoint, saveCheckpoint } from '../src/baseline/checkpoint.ts';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';

// Basic save/restore round trips live in baseline.test.ts; these cover the safety checks.
const proj = () => {
  const dir = mkdtempSync(join(tmpdir(), 'sp-cp-'));
  mkdirSync(join(dir, 'src'));
  writeFileSync(join(dir, 'src/a.css'), 'a{}');
  return dir;
};

describe('checkpoint safety', () => {
  test('rejects paths outside the project', () => {
    const dir = proj();
    expect(() => insideProject(dir, '../x.css')).toThrow(/outside the project/);
    expect(() => insideProject(dir, '/etc/hosts')).toThrow(/outside the project/);
    expect(() => insideProject(dir, '.')).toThrow(/outside the project/);
    expect(insideProject(dir, 'src/a.css')).toBe(join('src', 'a.css'));
  });

  test('rejects symlinks anywhere on the path', () => {
    const dir = proj();
    const outside = mkdtempSync(join(tmpdir(), 'sp-out-'));
    writeFileSync(join(outside, 'a.css'), 'secret');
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

  test('refuses a checkpoint whose saved copy is missing', () => {
    const dir = proj();
    saveCheckpoint(dir, 'fix-1', ['src/a.css']);
    // Simulate a half-deleted checkpoint.
    rmSync(join(dir, '.stretchproof/checkpoints/fix-1/files/src/a.css'));
    expect(() => restoreCheckpoint(dir, 'fix-1')).toThrow(/missing its copy/);
  });

  test('CLI honours --project and resolves files against the working directory', async () => {
    const dir = proj();
    const io = captureIo(); // a different temp dir
    expect(await run(['checkpoint', 'save', 'p1', join(dir, 'src/a.css'), '--project', dir], io)).toBe(0);
    expect(existsSync(join(dir, '.stretchproof/checkpoints/p1/manifest.json'))).toBe(true);
    writeFileSync(join(dir, 'src/a.css'), 'changed');
    expect(await run(['checkpoint', 'restore', 'p1', '--project', dir], captureIo(io.cwd))).toBe(0);
    expect(readFileSync(join(dir, 'src/a.css'), 'utf8')).toBe('a{}');
  });
});
