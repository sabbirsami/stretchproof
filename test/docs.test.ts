import { describe, expect, test } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

// Every Markdown file in git (plus new ones not yet added), minus generated copies and test data.
const markdown = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.md'], { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)
  .filter((f) => existsSync(f))
  .filter((f) => !/^(skills\/|plugin\/skills\/[^/]+\/scripts\/|test\/fixtures\/|bench\/site\/|node_modules\/)/.test(f));

const stripFences = (md: string) => md.replace(/^(```|~~~)[\s\S]*?^\1/gm, '');
const stripCode = (md: string) => stripFences(md).replace(/`[^`\n]*`/g, '');

/** GitHub's heading anchor: lowercase, drop punctuation except hyphens and spaces, spaces to hyphens. */
const stripTags = (text: string) => {
  // Repeat until nothing changes, so a tag split around another (<<b>b>) cannot survive.
  for (let prev = ''; prev !== text; ) [prev, text] = [text, text.replace(/<[^>]*>/g, '')];
  return text;
};
const slug = (heading: string) =>
  stripTags(heading.trim().toLowerCase())
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s/g, '-');

function anchors(file: string): Set<string> {
  const seen = new Map<string, number>();
  const out = new Set<string>();
  for (const m of stripFences(readFileSync(file, 'utf8')).matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const base = slug(m[1].replace(/`/g, ''));
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  return out;
}

function links(file: string): string[] {
  const md = stripCode(readFileSync(file, 'utf8'));
  const inline = [...md.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map((m) => m[1]);
  const refs = [...md.matchAll(/^\s*\[[^\]]+\]:\s*(\S+)/gm)].map((m) => m[1]);
  const html = [...md.matchAll(/\b(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
  return [...inline, ...refs, ...html].filter((l) => !/^(https?:|mailto:|data:)/.test(l));
}

describe('documentation links', () => {
  test('there is documentation to check', () => {
    expect(markdown).toContain('README.md');
    expect(markdown.length).toBeGreaterThan(10);
  });

  test.each(markdown)('%s: every relative link and anchor resolves', (file) => {
    const broken: string[] = [];
    for (const link of links(file)) {
      const [path, hash] = link.split('#');
      const target = path ? normalize(join(dirname(file), decodeURIComponent(path))) : file;
      if (!existsSync(target)) {
        broken.push(`${link} (no ${target})`);
        continue;
      }
      if (hash && target.endsWith('.md') && statSync(target).isFile() && !anchors(target).has(hash.toLowerCase())) {
        broken.push(`${link} (no heading #${hash} in ${target})`);
      }
    }
    expect(broken).toEqual([]);
  });
});

describe('community health files', () => {
  test('exist where GitHub looks for them', () => {
    for (const f of [
      'README.md', 'LICENSE', 'CHANGELOG.md', 'CONTRIBUTING.md', 'CODE_OF_CONDUCT.md', 'SECURITY.md', 'SUPPORT.md',
      '.github/PULL_REQUEST_TEMPLATE.md', '.github/ISSUE_TEMPLATE/config.yml',
      'docs/INSTALLATION.md', 'docs/USAGE.md', 'docs/CONFIGURATION.md', 'docs/AI-AGENTS.md', 'docs/VERIFICATION.md', 'docs/RELEASING.md',
    ]) expect(existsSync(f), f).toBe(true);
  });

  test('issue forms disable blank issues and route security reports privately', () => {
    const config = readFileSync('.github/ISSUE_TEMPLATE/config.yml', 'utf8');
    expect(config).toMatch(/^blank_issues_enabled: false$/m);
    expect(config).toMatch(/security\/advisories\/new/);
    const forms = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '.github/ISSUE_TEMPLATE/*.yml'], { encoding: 'utf8' }).split('\n').filter((f) => f && !f.endsWith('config.yml'));
    expect(forms.length).toBeGreaterThanOrEqual(4);
    for (const f of forms) expect(readFileSync(f, 'utf8'), f).toMatch(/^name: .+\ndescription: .+\n[\s\S]*^body:$/m);
  });
});
