import { describe, expect, test } from 'vitest';
import { flipWidths } from '../src/shared/media.ts';
import { heightFor, planWidths, splitByTouch } from '../src/sweep/widths.ts';

describe('flipWidths', () => {
  test.each([
    ['(min-width: 768px)', [768]],
    ['(max-width: 768px)', [769]],
    ['(width >= 40rem)', [640]],
    ['(width > 40rem)', [641]],
    ['(width < 64rem)', [1024]],
    ['(width <= 63.99rem)', [1024]],
    ['(40rem <= width)', [640]],
    ['(400px < width < 700px)', [401, 700]],
    ['(max-width: 63.99em)', [1024]],
    ['screen and (min-width: 47.9375em)', [767]],
  ])('%s', (text, expected) => {
    expect(flipWidths(text).sort((a, b) => a - b)).toEqual(expected);
  });

  test('ignores height and device-width conditions', () => {
    expect(flipWidths('(min-height: 600px)')).toEqual([]);
    expect(flipWidths('(max-device-width: 480px)')).toEqual([]);
  });
});

describe('planWidths', () => {
  test('adds both sides of every flip and clamps to the range', () => {
    const w = planWidths({ preset: 'quick', flips: [768, 769, 5000, 100] });
    expect(w).toEqual([320, 375, 767, 768, 769, 1280, 1920]);
  });

  test('standard preset includes devices, grid, and flips without duplicates', () => {
    const w = planWidths({ preset: 'standard', flips: [640, 768, 1024, 1280, 1536] });
    for (const x of [639, 640, 767, 768, 1023, 1024, 1279, 1280, 1535, 1536, 375, 412]) expect(w).toContain(x);
    expect(new Set(w).size).toBe(w.length);
    expect([...w].sort((a, b) => a - b)).toEqual(w);
    expect(w.length).toBeGreaterThan(50);
    expect(w.length).toBeLessThan(80);
  });

  test('heights follow phone, tablet, desktop proportions', () => {
    expect(heightFor(375)).toBe(812);
    expect(heightFor(320)).toBe(693);
    expect(heightFor(768)).toBe(1024);
    expect(heightFor(1280)).toBe(900);
  });

  test('splits at the touch threshold', () => {
    expect(splitByTouch([320, 1023, 1024, 1440])).toEqual({ touch: [320, 1023], desktop: [1024, 1440] });
  });
});
