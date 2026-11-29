import { describe, expect, test } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';

// Policy checks for .github: plain text rules, so no YAML dependency is needed.
const workflows = readdirSync('.github/workflows')
  .filter((f) => /\.ya?ml$/.test(f))
  .map((f) => join('.github/workflows', f));
const actionFiles = [...workflows, '.github/actions/setup/action.yml'];
const read = (p: string) => readFileSync(p, 'utf8');
const usesLines = (p: string) =>
  read(p)
    .split('\n')
    .map((l, i) => ({ line: i + 1, text: l.trim() }))
    .filter((l) => /^(- )?uses:/.test(l.text));

describe('GitHub workflows', () => {
  test('the expected workflows exist', () => {
    for (const f of ['ci.yml', 'security.yml', 'release.yml']) expect(existsSync(join('.github/workflows', f))).toBe(true);
    expect(existsSync('.github/dependabot.yml')).toBe(true);
  });

  test('every third-party action is pinned to a full commit SHA with a version comment', () => {
    for (const f of actionFiles) {
      for (const { line, text } of usesLines(f)) {
        const ref = text.replace(/^(- )?uses:\s*/, '');
        if (ref.startsWith('./')) {
          expect(existsSync(join(ref, 'action.yml')), `${f}:${line} local action ${ref}`).toBe(true);
          continue;
        }
        expect(ref, `${f}:${line}`).toMatch(/^[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+(\.\d+){0,2}$/);
      }
    }
  });

  test('every workflow defaults to read-only contents permission', () => {
    for (const f of workflows) expect(read(f), f).toMatch(/^permissions:\n {2}contents: read$/m);
  });

  test('write permissions are granted only to the jobs that need them', () => {
    const writes = workflows.flatMap((f) =>
      read(f)
        .split('\n')
        .filter((l) => /^\s+[\w-]+: write\b/.test(l))
        .map((l) => `${basename(f)}: ${l.trim().replace(/\s*#.*/, '')}`),
    );
    expect(writes.sort()).toEqual(
      [
        'release.yml: contents: write',
        'release.yml: id-token: write',
        'security.yml: security-events: write',
      ].sort(),
    );
  });

  test('checkouts do not persist the token', () => {
    for (const f of workflows) {
      const text = read(f);
      const checkouts = text.match(/uses: actions\/checkout@/g)?.length ?? 0;
      const persisted = text.match(/persist-credentials: false/g)?.length ?? 0;
      expect(persisted, f).toBe(checkouts);
    }
  });

  test('run steps never interpolate event or ref data directly (script injection)', () => {
    for (const f of workflows) {
      const runBlocks = read(f).split(/\n\s+- /).filter((b) => /\brun:/.test(b));
      for (const b of runBlocks) {
        const run = b.slice(b.indexOf('run:'));
        expect(run, f).not.toMatch(/\$\{\{\s*github\.(event|head_ref|ref_name|ref)\b/);
      }
    }
  });

  test('npm publishing is gated on a repository variable and a protected environment', () => {
    const release = read('.github/workflows/release.yml');
    expect(release).toMatch(/if: vars\.NPM_PUBLISH == 'true'/);
    expect(release).toMatch(/environment: npm/);
    expect(release).toMatch(/--draft/);
    expect(release).not.toMatch(/NPM_TOKEN|NODE_AUTH_TOKEN/);
  });

  test('the validator versions CI pins match what the repo was verified with', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toMatch(/CLAUDE_CODE_VERSION: \d+\.\d+\.\d+/);
    expect(ci).toMatch(/agentskills@[0-9a-f]{40}#subdirectory=skills-ref/);
  });
});
