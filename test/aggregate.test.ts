import { describe, expect, test } from 'vitest';
import { aggregate, toRanges } from '../src/aggregate/merge.ts';
import { fingerprint, groupKey } from '../src/aggregate/fingerprint.ts';
import type { RawFinding } from '../src/types.ts';

const finding = (over: Partial<RawFinding> = {}): RawFinding => ({
  rule: 'page-overflow',
  severity: 'error',
  message: 'm',
  selector: 'h1.title',
  structural: 'header>h11',
  domPath: 'html > body > header > h1',
  tag: 'h1',
  classes: ['title'],
  text: 'Hello',
  metric: 10,
  evidence: {},
  hints: [],
  source: [],
  ...over,
});

describe('toRanges', () => {
  test('consecutive tested widths merge', () => {
    expect(toRanges([320, 360, 375, 390, 414], new Set([320, 360, 375]))).toEqual([[320, 375]]);
  });
  test('gaps split ranges', () => {
    expect(toRanges([320, 375, 768, 1024, 1280], new Set([320, 1024]))).toEqual([[320, 320], [1024, 1024]]);
  });
});

describe('aggregate', () => {
  test('one issue per element with ranges, worst width and evidence', () => {
    const issues = aggregate('/', [320, 360, 375, 390], [
      { width: 320, findings: [finding({ metric: 77, evidence: { overflowPx: 77 } })] },
      { width: 360, findings: [finding({ metric: 37, evidence: { overflowPx: 37 } })] },
      { width: 375, findings: [finding({ metric: 22 })] },
      { width: 390, findings: [] },
    ]);
    expect(issues).toHaveLength(1);
    expect(issues[0].ranges).toEqual([[320, 375]]);
    expect(issues[0].worstWidth).toBe(320);
    expect(issues[0].evidence.overflowPx).toBe(77);
  });

  test('two disjoint ranges stay in one issue', () => {
    const issues = aggregate('/', [320, 375, 768, 1024], [
      { width: 320, findings: [finding()] },
      { width: 1024, findings: [finding()] },
    ]);
    expect(issues[0].ranges).toEqual([[320, 320], [1024, 1024]]);
  });

  test('editing classes keeps the fingerprint; route changes it but not the group key', () => {
    const a = finding({ classes: ['w-[397px]'], selector: 'h1.w-[397px]' });
    const b = finding({ classes: ['w-full'], selector: 'h1.w-full' });
    expect(fingerprint(a, '/')).toBe(fingerprint(b, '/'));
    expect(fingerprint(a, '/')).not.toBe(fingerprint(a, '/about'));
    expect(groupKey(a)).toBe(groupKey(b));
  });

  test('info advisories do not merge with failures on the same element', () => {
    const issues = aggregate('/', [375, 1280], [
      { width: 375, findings: [finding({ rule: 'target-size', severity: 'info' })] },
      { width: 1280, findings: [finding({ rule: 'target-size', severity: 'warn' })] },
    ]);
    expect(issues.map((i) => i.severity)).toEqual(['warn', 'info']);
  });
});
