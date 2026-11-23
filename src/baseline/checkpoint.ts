import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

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

/** Copy files aside so a fix can be reverted byte for byte, without relying on git state. */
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

export function listCheckpoints(root: string): string[] {
  const dir = join(root, '.stretchproof', 'checkpoints');
  return existsSync(dir) ? readdirSync(dir).sort() : [];
}
