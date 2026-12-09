import { describe, expect, test } from 'vitest';
import { renderAgent } from '../src/report/agent.ts';
import { renderHtml } from '../src/report/html.ts';
import { renderMarkdown } from '../src/report/markdown.ts';
import { renderTerminal } from '../src/report/terminal.ts';
import type { Issue, ScanResult } from '../src/types.ts';

const issue = (over: Partial<Issue> = {}): Issue => ({
  fingerprint: 'abc123def456',
  groupKey: 'g1',
  rule: 'page-overflow',
  severity: 'error',
  route: '/',
  message: '<h1> extends 37px past the 360px viewport',
  selector: 'header > h1.hero-title',
  structural: 'header>h11',
  domPath: 'html > body > header > h1',
  tag: 'h1',
  classes: ['hero-title'],
  text: 'Fresh produce',
  ranges: [[320, 412]],
  widths: [320, 360, 412],
  worstWidth: 320,
  evidence: { overflowPx: 37, viewportWidth: 360 },
  hints: ['white-space: nowrap keeps text on one line'],
  source: [{ via: 'search', file: 'app/page.tsx', line: 8, score: 9 }],
  breakpoint: 'below sm',
  ...over,
});

const result = (issues: Issue[]): ScanResult => ({
  schemaVersion: 1,
  tool: { name: 'stretchproof', version: '0.1.0' },
  baseUrl: 'http://localhost:3000',
  preset: 'standard',
  range: [320, 1920],
  touchThreshold: 1024,
  startedAt: '2026-11-23T10:00:00.000Z',
  durationMs: 1234,
  routes: [{ route: '/', url: 'http://localhost:3000/', widths: [320], flips: [], durationMs: 1 }],
  issues,
  summary: {
    error: issues.filter((i) => i.severity === 'error').length,
    warn: issues.filter((i) => i.severity === 'warn').length,
    info: issues.filter((i) => i.severity === 'info').length,
    routes: 2,
    widths: 60,
  },
});

const shared = [issue(), issue({ route: '/about', fingerprint: 'zzz999' }), issue({ rule: 'target-size', severity: 'info', groupKey: 'g2' })];

describe('agent format', () => {
  // Gemini CLI 0.71.1 treats a command argument that also appeared in an earlier command's output as
  // untrusted, and refuses it in headless mode (asks in interactive mode, even with YOLO). The skills
  // re-run scans with the URL, so the agent format must not echo it. Seen live on 2026-11-29.
  test('the header does not repeat the scanned URL', () => {
    const out = renderAgent(result([issue({})]));
    expect(out).not.toContain('http://localhost:3000');
    expect(out).not.toContain('localhost');
  });

  test('one line per group with id, range, selector, evidence, source, hint', () => {
    const out = renderAgent(result(shared));
    const lines = out.split('\n');
    expect(lines[0]).toMatch(/^# stretchproof 2 error, 0 warn \(1 info hidden\)/);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain('E page-overflow id=abc123def456 route=/(+1)');
    expect(lines[1]).toContain('w=320–412px(below sm)');
    expect(lines[1]).toContain('ev=overflowPx:37');
    expect(lines[1]).toContain('src="app/page.tsx:8"');
  });

  test('caps groups and says how many were cut', () => {
    const many = Array.from({ length: 5 }, (_, n) => issue({ groupKey: `k${n}`, fingerprint: `f${n}`, selector: `div.item-${n}` }));
    expect(renderAgent(result(many), { limit: 2 })).toContain('… 3 more groups');
  });
});

describe('markdown', () => {
  test('groups by severity and states the width count', () => {
    const md = renderMarkdown(result(shared));
    expect(md).toContain('at **60** widths (320–1920px)');
    expect(md).toContain('## Errors');
    expect(md).toContain('`/`, `/about`');
    expect(md).not.toContain('## Notes');
  });
});

describe('html', () => {
  test('self-contained: no external URLs besides the scanned site', () => {
    const html = renderHtml(result(shared));
    const urls = [...html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map((m) => m[1]);
    expect(urls).toEqual([]);
    expect(html).toContain('&lt;h1&gt; extends 37px');
  });
});

describe('empty results', () => {
  test('every format says the page passed', () => {
    const r = result([]);
    expect(renderTerminal(r, { color: false })).toContain('No layout problems found');
    expect(renderAgent(r)).toContain('OK no issues');
    expect(renderMarkdown(r)).toContain('No layout problems found');
    expect(renderHtml(r)).toContain('No layout problems found');
  });
});

describe('partial results', () => {
  test('a clean scan with a failed route never reads as a pass', () => {
    const r = result([]);
    r.routes.push({ route: '/terms', url: 'http://localhost:3000/terms', widths: [], flips: [], durationMs: 1, error: 'browserContext.newPage: Target crashed' });
    const terminal = renderTerminal(r, { color: false });
    expect(terminal).toContain('route /terms failed: browserContext.newPage: Target crashed');
    expect(terminal).toContain('No layout problems found on 1 of 2 routes; 1 could not be scanned');
    expect(terminal).not.toContain('✓');
    expect(renderAgent(r)).toContain('PARTIAL no issues at or above warn on 1 of 2 routes; 1 not scanned');
    expect(renderAgent(r)).not.toContain('OK no issues');
    expect(renderMarkdown(r)).toContain('**No layout problems found on 1 of 2 routes; 1 could not be scanned.**');
    const html = renderHtml(r);
    expect(html).toContain('No layout problems found on 1 of 2 routes; 1 could not be scanned');
    expect(html).not.toContain('<p class="ok">');
  });
});

describe('grouping', () => {
  test('repeated components with the same rule and selector become one group with a count', () => {
    const repeated = [0, 1, 2].map((n) => issue({ rule: 'image-distortion', severity: 'warn', selector: 'article.card > img.thumb', groupKey: `img${n}`, fingerprint: `i${n}` }));
    const out = renderAgent(result(repeated));
    expect(out.split('\n')).toHaveLength(2);
    expect(out).toContain(' x3 ');
  });

  test('accepted issues are labelled, not shown as plain failures', () => {
    const out = renderAgent(result([issue({ known: 'accepted' })]));
    expect(out).toContain('E[accepted] page-overflow');
    expect(out.split('\n')[0]).toContain('(1 accepted/baseline)');
  });
});
