import { describe, expect, test } from 'vitest';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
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

describe('restore is all or nothing', () => {
  const twoFiles = () => {
    const dir = proj();
    writeFileSync(join(dir, 'src/b.css'), 'b{}');
    saveCheckpoint(dir, 'fix-1', ['src/a.css', 'src/b.css']);
    writeFileSync(join(dir, 'src/a.css'), 'a-changed');
    writeFileSync(join(dir, 'src/b.css'), 'b-changed');
    return dir;
  };
  const contents = (dir: string) => [readFileSync(join(dir, 'src/a.css'), 'utf8'), readFileSync(join(dir, 'src/b.css'), 'utf8')];
  const leftovers = (dir: string) => readdirSync(join(dir, 'src')).filter((n) => n.includes('.sp-'));

  test('a symlink swapped in after validation is refused, and nothing is written through it', () => {
    const dir = twoFiles();
    const outside = join(mkdtempSync(join(tmpdir(), 'sp-out-')), 'victim.css');
    writeFileSync(outside, 'victim');
    expect(() =>
      restoreCheckpoint(dir, 'fix-1', {
        afterValidate: () => {
          rmSync(join(dir, 'src/b.css'));
          symlinkSync(outside, join(dir, 'src/b.css'));
        },
      }),
    ).toThrow(/symlink/);
    expect(readFileSync(outside, 'utf8')).toBe('victim');
    expect(readFileSync(join(dir, 'src/a.css'), 'utf8')).toBe('a-changed');
    expect(leftovers(dir)).toEqual([]);
  });

  test('a parent directory swapped for a symlink after validation is refused', () => {
    const dir = twoFiles();
    const outside = mkdtempSync(join(tmpdir(), 'sp-out-'));
    expect(() =>
      restoreCheckpoint(dir, 'fix-1', {
        afterValidate: () => {
          renameSync(join(dir, 'src'), join(dir, 'src-moved'));
          symlinkSync(outside, join(dir, 'src'));
        },
      }),
    ).toThrow(/symlink/);
    expect(readdirSync(outside)).toEqual([]);
  });

  test('a file replaced by a directory is refused and the directory is kept', () => {
    const dir = twoFiles();
    rmSync(join(dir, 'src/b.css'));
    mkdirSync(join(dir, 'src/b.css'));
    writeFileSync(join(dir, 'src/b.css/keep.txt'), 'keep');
    expect(() => restoreCheckpoint(dir, 'fix-1')).toThrow(/no longer a regular file/);
    expect(readFileSync(join(dir, 'src/b.css/keep.txt'), 'utf8')).toBe('keep');
    expect(readFileSync(join(dir, 'src/a.css'), 'utf8')).toBe('a-changed');
  });

  test('a failure while committing rolls every file back', () => {
    const dir = twoFiles();
    expect(() =>
      restoreCheckpoint(dir, 'fix-1', {
        beforeCommit: (i) => {
          if (i === 1) throw new Error('disk full');
        },
      }),
    ).toThrow(/disk full/);
    expect(contents(dir)).toEqual(['a-changed', 'b-changed']);
    expect(leftovers(dir)).toEqual([]);
  });

  test('one missing saved copy means no file is restored', () => {
    const dir = twoFiles();
    rmSync(join(dir, '.stretchproof/checkpoints/fix-1/files/src/b.css'));
    expect(() => restoreCheckpoint(dir, 'fix-1')).toThrow(/missing its copy of src.b\.css/);
    expect(contents(dir)).toEqual(['a-changed', 'b-changed']);
  });

  test.each([
    ['not JSON', '{oops', /unreadable manifest/],
    ['files not an array', '{"files":"src/a.css"}', /invalid manifest/],
    ['path not a string', '{"files":[{"path":1,"existed":true}]}', /invalid manifest/],
    ['empty path', '{"files":[{"path":"","existed":false}]}', /invalid manifest/],
    ['existed not boolean', '{"files":[{"path":"src/a.css","existed":"yes"}]}', /invalid manifest/],
    ['absolute path', '{"files":[{"path":"/etc/hosts","existed":false}]}', /outside the project/],
  ])('a malicious manifest (%s) is refused without changes', (_name, body, error) => {
    const dir = twoFiles();
    writeFileSync(join(dir, '.stretchproof/checkpoints/fix-1/manifest.json'), body);
    expect(() => restoreCheckpoint(dir, 'fix-1')).toThrow(error);
    expect(contents(dir)).toEqual(['a-changed', 'b-changed']);
  });

  test('a successful restore leaves no temporary files', () => {
    const dir = twoFiles();
    restoreCheckpoint(dir, 'fix-1');
    expect(contents(dir)).toEqual(['a{}', 'b{}']);
    expect(leftovers(dir)).toEqual([]);
  });
});
