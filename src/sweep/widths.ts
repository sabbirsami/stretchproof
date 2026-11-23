export type Preset = 'quick' | 'standard' | 'deep';

export const PRESETS: readonly Preset[] = ['quick', 'standard', 'deep'];

/** Common device CSS widths. */
export const DEVICE_WIDTHS = [320, 360, 375, 390, 393, 412, 414, 430, 768, 820, 834, 1024, 1180, 1280, 1366, 1440, 1536, 1920];

const QUICK_BASE = [320, 375, 768, 1280];

export interface WidthPlanInput {
  preset: Preset;
  min?: number;
  max?: number;
  /** Flip widths from media queries (see shared/media.ts). */
  flips?: number[];
}

function grid(min: number, max: number, step: number): number[] {
  const out: number[] = [];
  for (let w = min; w <= max; w += step) out.push(w);
  return out;
}

export function planWidths({ preset, min = 320, max = 1920, flips = [] }: WidthPlanInput): number[] {
  let base: number[];
  if (preset === 'quick') base = QUICK_BASE;
  else if (preset === 'standard') base = [...DEVICE_WIDTHS, ...grid(min, max, 40)];
  else base = [...DEVICE_WIDTHS, ...grid(min, max, 8)];
  const pairs = flips.flatMap((f) => [f - 1, f]);
  const all = [...base, ...pairs, min, max].map((w) => Math.round(w)).filter((w) => w >= min && w <= max);
  return [...new Set(all)].sort((a, b) => a - b);
}

/** Viewport height for a width: phone, tablet, or desktop proportions (KTD6). */
export function heightFor(width: number): number {
  if (width < 600) return Math.min(932, Math.max(568, Math.round(width * 2.165)));
  if (width < 1024) return Math.round(width * 1.333);
  return 900;
}

export function splitByTouch(widths: number[], threshold = 1024): { touch: number[]; desktop: number[] } {
  return {
    touch: widths.filter((w) => w < threshold),
    desktop: widths.filter((w) => w >= threshold),
  };
}
