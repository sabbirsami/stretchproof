import { randomBytes } from 'node:crypto';
import { closeSync, constants as fsConstants, copyFileSync, existsSync, fstatSync, lstatSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

interface Manifest {
  id: string;
  createdAt: string;
  files: Array<{ path: string; existed: boolean }>;
}

const ID = /^[\w.-]{1,64}$/;

/** Project-relative path for `file`; throws for anything outside `root` or reached through a symlink. */
export function insideProject(root: string, file: string): string {
  const base = resolve(root);
  const rel = relative(base, resolve(base, file));
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error(`${file} is outside the project`);
  let cur = base;
  for (const part of rel.split(sep)) {
    cur = join(cur, part);
    let isLink: boolean;
    try {
      isLink = lstatSync(cur).isSymbolicLink();
    } catch {
      break; // the rest of the path does not exist yet
    }
    if (isLink) throw new Error(`${file} goes through a symlink; checkpoints only cover regular files inside the project`);
  }
  return rel;
}

/**
 * Make the state folder ignore itself (`.gitignore` with `*`), whichever command creates it first, so
 * results and file copies never get committed. Create-only, in one step: an existing file is kept.
 */
export function ignoreStateDir(dir: string): void {
  try {
    writeFileSync(join(dir, '.gitignore'), '*\n', { flag: 'wx' });
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
  }
}

/**
 * A project file's bytes, or null when it does not exist. Opened once without following a symlink
 * (O_NOFOLLOW where the platform has it) and checked on that descriptor, so the file cannot be
 * swapped between the check and the read.
 */
function readRegular(src: string, rel: string): Buffer | null {
  let fd: number;
  try {
    fd = openSync(src, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code === 'ENOENT') return null;
    if (code === 'ELOOP') throw new Error(`${rel} is a symlink`);
    if (code === 'EISDIR' || code === 'EPERM' || code === 'EACCES') throw new Error(`${rel} is not a regular file`);
    throw err;
  }
  try {
    if (!fstatSync(fd).isFile()) throw new Error(`${rel} is not a regular file`);
    return readFileSync(fd);
  } finally {
    closeSync(fd);
  }
}

/** Copy files aside so a fix can be reverted byte for byte, without relying on git state. */
export function saveCheckpoint(root: string, id: string, files: string[]): Manifest {
  if (!ID.test(id)) throw new Error(`invalid checkpoint id "${id}"`);
  const rels = files.map((f) => insideProject(root, f));
  // Read every file before writing anything, each through one descriptor: what was checked is what is saved.
  const contents = rels.map((rel) => readRegular(join(root, rel), rel));
  const dir = join(root, '.stretchproof', 'checkpoints', id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'files'), { recursive: true });
  // The state folder ignores itself, whichever command creates it first, so file copies never get committed.
  ignoreStateDir(join(root, '.stretchproof'));
  const manifest: Manifest = { id, createdAt: new Date().toISOString(), files: [] };
  rels.forEach((rel, i) => {
    const body = contents[i];
    if (body) {
      mkdirSync(dirname(join(dir, 'files', rel)), { recursive: true });
      writeFileSync(join(dir, 'files', rel), body);
    }
    manifest.files.push({ path: rel, existed: body !== null });
  });
  writeFileSync(join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  return manifest;
}

export interface RestoreHooks {
  /** Test seam: runs after validation, before any file is touched. */
  afterValidate?: () => void;
  /** Test seam: runs before each file is moved into place during commit. */
  beforeCommit?: (index: number) => void;
}

function readManifest(dir: string, id: string): Manifest {
  let m: unknown;
  try {
    m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
  } catch (err) {
    throw new Error(`checkpoint ${id} has an unreadable manifest (${(err as Error).message})`);
  }
  const ok =
    typeof m === 'object' &&
    m !== null &&
    Array.isArray((m as Manifest).files) &&
    (m as Manifest).files.every((f) => f && typeof f.path === 'string' && f.path.length > 0 && typeof f.existed === 'boolean');
  if (!ok) throw new Error(`checkpoint ${id} has an invalid manifest`);
  return m as Manifest;
}

const lexists = (p: string) => {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
};
const sidecar = (target: string, tag: string) => join(dirname(target), `.${basename(target)}.sp-${tag}-${process.pid}-${randomBytes(4).toString('hex')}`);

/**
 * Put every checkpointed file back, all or nothing:
 * 1. validate the manifest, every path, and that every saved copy exists;
 * 2. re-check each path and stage the saved copy beside its target (a failure removes the staged copies);
 * 3. move the current file aside and rename the staged copy into place (rename replaces a symlink
 *    instead of writing through it); any failure moves every file back.
 */
export function restoreCheckpoint(root: string, id: string, hooks: RestoreHooks = {}): Manifest {
  if (!ID.test(id)) throw new Error(`invalid checkpoint id "${id}"`);
  const dir = join(root, '.stretchproof', 'checkpoints', id);
  if (!existsSync(join(dir, 'manifest.json'))) throw new Error(`no checkpoint named "${id}"`);
  const manifest = readManifest(dir, id);
  for (const f of manifest.files) {
    insideProject(root, f.path);
    if (f.existed && !existsSync(join(dir, 'files', f.path))) throw new Error(`checkpoint ${id} is missing its copy of ${f.path}`);
  }
  hooks.afterValidate?.();

  const staged: Array<{ target: string; tmp?: string }> = [];
  try {
    for (const f of manifest.files) {
      insideProject(root, f.path); // again: the tree may have changed since validation
      const target = join(root, f.path);
      if (lexists(target) && !lstatSync(target).isFile()) throw new Error(`${f.path} is no longer a regular file; restore it by hand`);
      if (!f.existed) {
        staged.push({ target });
        continue;
      }
      mkdirSync(dirname(target), { recursive: true });
      const tmp = sidecar(target, 'restore');
      copyFileSync(join(dir, 'files', f.path), tmp, fsConstants.COPYFILE_EXCL);
      staged.push({ target, tmp });
    }
  } catch (err) {
    for (const s of staged) if (s.tmp) rmSync(s.tmp, { force: true });
    throw err;
  }

  const moved: Array<{ target: string; backup?: string }> = [];
  try {
    staged.forEach((s, i) => {
      hooks.beforeCommit?.(i);
      let backup: string | undefined;
      if (lexists(s.target)) {
        backup = sidecar(s.target, 'backup');
        renameSync(s.target, backup);
      }
      moved.push({ target: s.target, backup });
      if (s.tmp) renameSync(s.tmp, s.target);
    });
  } catch (err) {
    for (const m of moved.reverse()) {
      if (m.backup) renameSync(m.backup, m.target);
      else rmSync(m.target, { force: true });
    }
    for (const s of staged) if (s.tmp) rmSync(s.tmp, { force: true });
    throw err;
  }
  for (const m of moved) if (m.backup) rmSync(m.backup, { force: true });
  return manifest;
}

export function listCheckpoints(root: string): string[] {
  const dir = join(root, '.stretchproof', 'checkpoints');
  return existsSync(dir) ? readdirSync(dir).sort() : [];
}
