import { scanBreakpoints } from './breakpoints.ts';
import { measure } from './measure.ts';
import { ensureDeviceViewport, readViewportMeta } from './rules/viewport-meta.ts';

declare const __SP_VERSION__: string;

const api = {
  version: __SP_VERSION__,
  breakpoints: scanBreakpoints,
  measure,
  readViewportMeta,
  ensureDeviceViewport,
};

(window as unknown as { __stretchproof: typeof api }).__stretchproof = api;

export type DetectorApi = typeof api;
