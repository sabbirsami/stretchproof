import { describe, expect, test } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve('.');
const node = (args: string[], cwd = root) => spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });

describe('repository scripts', () => {
  // Node resolves symlinks in import.meta.url but not in process.argv[1]; an entry check that compares
  // them as plain strings makes a script silently do nothing from a symlinked checkout (and, with a
  // hand-built file:// URL, on Windows).
  test.skipIf(process.platform === 'win32')('run when invoked through a symlinked path', () => {
    const link = join(mkdtempSync(join(tmpdir(), 'sp-link-')), 'repo');
    symlinkSync(root, link, 'dir');
    expect(node([join(link, 'scripts/check-versions.mjs')]).stdout).toMatch(/✓ version/);
    expect(node([join(link, 'scripts/sync-skills.mjs'), '--check']).stdout).toMatch(/skills up to date/);
    expect(node([join(link, 'scripts/build.mjs')]).stdout).toMatch(/built stretchproof/);
  });
});

describe('release notes', () => {
  const changelog = [
    '# Changelog',
    '## [Unreleased]',
    '- next thing',
    '## [1.2.0] - 2026-01-02',
    '### Added',
    '- a feature',
    '',
    '## [1.1.0] - 2025-12-01',
    '- older',
    '',
    '[Unreleased]: https://example.com/compare/v1.2.0...HEAD',
    '[1.2.0]: https://example.com/releases/tag/v1.2.0',
  ].join('\n');

  test('extracts one section without its neighbours or link references', async () => {
    // @ts-ignore - plain ESM script
    const { releaseNotes } = await import('../scripts/release-notes.mjs');
    expect(releaseNotes(changelog, 'v1.2.0')).toBe('### Added\n- a feature\n');
    expect(releaseNotes(changelog, '1.1.0')).toBe('- older\n');
    expect(() => releaseNotes(changelog, '9.9.9')).toThrow(/no "## \[9.9.9\]"/);
    expect(() => releaseNotes('## [2.0.0] - 2026-01-01\n\n', '2.0.0')).toThrow(/empty/);
  });

  test('the current version has release notes', () => {
    const r = node(['scripts/release-notes.mjs', JSON.parse(readFileSync('package.json', 'utf8')).version]);
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/### /);
    expect(r.stdout).not.toMatch(/^\[[^\]]+\]: http/m);
  });
});
