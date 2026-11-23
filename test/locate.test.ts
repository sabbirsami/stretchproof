import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { join } from 'node:path';
import { chromium, type Browser } from 'playwright';
import { listSourceFiles, relativize, searchSource } from '../src/locate/search.ts';
import { breakpointLabel, readTailwindBreakpoints, TAILWIND_DEFAULTS } from '../src/locate/tailwind.ts';
import { scan } from '../src/sweep/runner.ts';
import type { Issue } from '../src/types.ts';
import { FIXTURES, serveDir, type StaticServer } from './helpers/server.ts';

const project = join(FIXTURES, 'project-next');

const issue = (over: Partial<Issue>): Issue => ({
  fingerprint: 'f',
  groupKey: 'g',
  rule: 'page-overflow',
  severity: 'error',
  route: '/',
  message: '',
  selector: '',
  structural: '',
  domPath: '',
  tag: 'h1',
  classes: [],
  text: '',
  ranges: [[320, 375]],
  widths: [320, 375],
  worstWidth: 320,
  evidence: {},
  hints: [],
  source: [],
  ...over,
});

describe('searchSource', () => {
  const files = listSourceFiles(project);

  test('skips dependencies and build output', () => {
    expect(files.map((f) => f.path).some((p) => p.includes('node_modules') || p.startsWith('.next'))).toBe(false);
    expect(files.map((f) => f.path)).toContain('app/(marketing)/about/page.tsx');
  });

  test('ranks the component with the culprit classes first, on the right line', () => {
    const hints = searchSource(issue({ classes: ['hero-title', 'text-6xl', 'w-[397px]', 'tracking-tight'], text: 'Fresh produce, delivered' }), files);
    expect(hints[0]).toMatchObject({ via: 'search', file: 'app/page.tsx', line: 8 });
  });

  test('finds a file by text when classes are generic', () => {
    const hints = searchSource(issue({ tag: 'p', classes: [], text: 'About page copy that mentions our wholesale team.' }), files);
    expect(hints[0]?.file).toBe('app/(marketing)/about/page.tsx');
  });

  test('uses a component name from dev metadata', () => {
    const hints = searchSource(issue({ tag: 'nav', classes: ['flex'], text: 'Home', source: [{ via: 'react', component: 'Header' }] }), files);
    expect(hints[0]?.file).toBe('components/Header.tsx');
  });

  test('relativizes absolute dev paths inside the project', () => {
    expect(relativize({ via: 'react', file: join(project, 'app/page.tsx') }, project).file).toBe('app/page.tsx');
  });
});

describe('tailwind breakpoints', () => {
  test('reads v4 @theme additions on top of defaults', () => {
    const bps = readTailwindBreakpoints(project, listSourceFiles(project));
    expect(bps).toEqual({ ...TAILWIND_DEFAULTS, tablet: 768 });
  });

  test('no tailwind means no names', () => {
    expect(readTailwindBreakpoints(join(FIXTURES, 'project-none'), [])).toBeNull();
  });

  test('labels ranges with breakpoint names', () => {
    expect(breakpointLabel([[320, 767]], TAILWIND_DEFAULTS)).toBe('below md');
    expect(breakpointLabel([[640, 767]], TAILWIND_DEFAULTS)).toBe('sm to below md');
    expect(breakpointLabel([[1024, 1920]], TAILWIND_DEFAULTS)).toBe('lg and up');
  });
});

describe('dev metadata', () => {
  let server: StaticServer;
  let browser: Browser;
  beforeAll(async () => {
    server = await serveDir(FIXTURES);
    browser = await chromium.launch();
  });
  afterAll(async () => {
    await browser?.close();
    await server?.close();
  });

  test('React fiber debug source and owner names become hints', async () => {
    const r = await scan({ baseUrl: server.url, routes: ['/react-dev'], browser, preset: 'quick', settleMs: 0 });
    const overflow = r.issues.find((i) => i.rule === 'page-overflow');
    expect(overflow?.source[0]).toMatchObject({ via: 'react', file: '/repo/app/page.tsx', line: 8, component: 'HeroSection' });
  });
});
