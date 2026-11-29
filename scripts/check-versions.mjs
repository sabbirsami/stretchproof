#!/usr/bin/env node
// Fails when a shipped manifest, the generated skills, CLI_RANGE or CHANGELOG.md disagree with package.json.
// Usage: node scripts/check-versions.mjs [vX.Y.Z]   (an optional release tag must equal v<version>,
// and its CHANGELOG.md heading must carry a release date)
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLI_RANGE, satisfies } from '../plugin/scripts/sp.mjs';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const json = (p) => JSON.parse(read(p));

export function checkVersions(tag) {
  const v = json('package.json').version;
  const problems = [];
  for (const p of ['plugin/.codex-plugin/plugin.json', 'plugin/.claude-plugin/plugin.json']) {
    if (json(p).version !== v) problems.push(`${p} has version ${json(p).version}, package.json has ${v}`);
  }
  for (const s of ['stretchproof-scan', 'stretchproof-fix']) {
    if (!read(`skills/${s}/SKILL.md`).includes(`  version: "${v}"`)) problems.push(`skills/${s}/SKILL.md metadata is not ${v} (run npm run skills)`);
  }
  if (!satisfies(v, CLI_RANGE)) problems.push(`CLI_RANGE ${CLI_RANGE} in plugin/scripts/sp.mjs does not accept ${v}; update it and the skills' npx fallback`);
  if (!read('CHANGELOG.md').includes(`## [${v}]`)) problems.push(`CHANGELOG.md has no "## [${v}]" section`);
  if (tag && tag !== `v${v}`) problems.push(`tag ${tag} does not match package version v${v}`);
  // A tagged release must not ship placeholder text left for the maintainer to fill in.
  if (tag) {
    for (const p of ['README.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md', 'CONTRIBUTING.md']) {
      if (/to be added before launch/i.test(read(p))) problems.push(`${p} still has a "to be added before launch" placeholder`);
    }
  }
  // A tagged release needs its date in the changelog heading, not "unreleased".
  if (tag && !read('CHANGELOG.md').split(/\r?\n/).some((l) => /^## \[[^\]]+\] - \d{4}-\d{2}-\d{2}$/.test(l) && l.startsWith(`## [${v}]`))) {
    problems.push(`CHANGELOG.md heading for ${v} needs a release date ("## [${v}] - YYYY-MM-DD") before tagging`);
  }
  return { version: v, problems };
}

// Compare real paths: argv[1] keeps symlinks that import.meta.url resolves.
if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const { version, problems } = checkVersions(process.argv[2]);
  if (problems.length) {
    console.error(problems.map((p) => `✖ ${p}`).join('\n'));
    process.exit(1);
  }
  console.log(`✓ version ${version} is consistent across package, plugins, skills, resolver and changelog`);
}
