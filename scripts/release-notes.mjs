#!/usr/bin/env node
// Prints the CHANGELOG.md section for one version, for the GitHub release body.
// Usage: node scripts/release-notes.mjs <version> > notes.md   (version with or without a leading "v")
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');

/** The body of `## [version]` up to the next `## [` heading, without link reference definitions. */
export function releaseNotes(changelog, version) {
  const v = version.replace(/^v/, '');
  const lines = changelog.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## [${v}]`));
  if (start === -1) throw new Error(`CHANGELOG.md has no "## [${v}]" section`);
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => l.startsWith('## ['));
  const body = (end === -1 ? rest : rest.slice(0, end))
    .filter((l) => !/^\[[^\]]+\]:\s*\S/.test(l))
    .join('\n')
    .trim();
  if (!body) throw new Error(`CHANGELOG.md "## [${v}]" section is empty`);
  return `${body}\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const version = process.argv[2];
  if (!version) {
    console.error('usage: node scripts/release-notes.mjs <version>');
    process.exit(2);
  }
  try {
    process.stdout.write(releaseNotes(readFileSync(join(root, 'CHANGELOG.md'), 'utf8'), version));
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
