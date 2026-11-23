import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

interface Manifest {
  id: string;
  createdAt: string;
  files: Array<{ path: string; existed: boolean }>;
}

const ID = /^[\w.-]{1,64}$/;

function inside(root: string, file: string): string {
  const abs = resolve(root, file);
  const rel = relative(root, abs);
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error(`${file} is outside the project`);
  return rel;
}

/** Copy files aside so a fix can be reverted byte for byte, without relying on git state. */
export function saveCheckpoint(root: string, id: string, files: string[]): Manifest {
  if (!ID.test(id)) throw new Error(`invalid checkpoint id "${id}"`);
  const dir = join(root, '.stretchproof', 'checkpoints', id);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(join(dir, 'files'), { recursive: true });
  const manifest: Manifest = { id, createdAt: new Date().toISOString(), files: [] };
  for (const f of files) {
    const rel = inside(root, f);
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
