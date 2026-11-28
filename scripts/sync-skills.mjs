#!/usr/bin/env node
// One source, many installs. The skills in plugin/skills/ are canonical. This script
//   - copies the dependency-free scripts from plugin/scripts/ into each skill's scripts/ folder, and
//   - writes portable copies to skills/stretchproof-<name>/ (prefixed names, Agent Skills metadata),
//     which ship in the npm package and are what `stretchproof setup` installs.
// `--check` reports stale files instead of writing (CI and tests use it).
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = {
  scan: ['sp.mjs'],
  fix: ['sp.mjs', 'guard.mjs', 'guard-lib.mjs', 'guard-agents.mjs', 'local-url.mjs', 'fix-session.mjs', 'opencode-gate.mjs'],
};

function listFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? listFiles(join(dir, n)) : [join(dir, n)]));
}

function portable(skillMd, name, source, version) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(skillMd);
  if (!m) throw new Error(`${source}/SKILL.md: missing frontmatter`);
  const description = /^description: (.*)$/m.exec(m[1])?.[1];
  if (!description) throw new Error(`${source}/SKILL.md: missing description`);
  const front = ['---', `name: ${name}`, `description: ${description}`, 'license: MIT', 'metadata:', '  author: stretchproof', `  version: "${version}"`, '---'].join('\n');
  return `${front}\n<!-- Generated from ${source} in the stretchproof repository (npm run skills). Edit the source, not this copy. -->\n${skillMd.slice(m[0].length)}`;
}

function expected() {
  const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
  const files = new Map();
  for (const [skill, scripts] of Object.entries(SCRIPTS)) {
    const src = join(root, 'plugin', 'skills', skill);
    const out = join(root, 'skills', `stretchproof-${skill}`);
    for (const s of scripts) {
      const body = readFileSync(join(root, 'plugin', 'scripts', s), 'utf8');
      files.set(join(src, 'scripts', s), body);
      files.set(join(out, 'scripts', s), body);
    }
    for (const f of listFiles(src)) {
      const rel = relative(src, f);
      if (rel.split(/[\\/]/)[0] === 'scripts') continue;
      const body = readFileSync(f, 'utf8');
      files.set(join(out, rel), rel === 'SKILL.md' ? portable(body, `stretchproof-${skill}`, `plugin/skills/${skill}`, version) : body);
    }
  }
  return files;
}

export async function syncSkills({ check = false } = {}) {
  const want = expected();
  const managed = Object.keys(SCRIPTS).flatMap((s) => [...listFiles(join(root, 'skills', `stretchproof-${s}`)), ...listFiles(join(root, 'plugin', 'skills', s, 'scripts'))]);
  const stale = [];
  for (const [path, body] of want) if (!existsSync(path) || readFileSync(path, 'utf8') !== body) stale.push(relative(root, path));
  for (const path of managed) if (!want.has(path)) stale.push(relative(root, path));
  if (!check) {
    for (const path of managed) if (!want.has(path)) rmSync(path);
    for (const [path, body] of want) {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, body);
    }
  }
  return { stale };
}

// Compare real paths: argv[1] keeps symlinks that import.meta.url resolves.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const check = process.argv.includes('--check');
  const { stale } = await syncSkills({ check });
  if (check && stale.length) {
    console.error(`stale generated skill files (run npm run skills):\n  ${stale.join('\n  ')}`);
    process.exit(1);
  }
  console.log(check ? 'skills up to date' : `skills synced (${stale.length} file(s) updated)`);
}
