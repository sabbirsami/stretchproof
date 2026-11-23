import { scanBreakpoints } from './breakpoints.ts';
import { measure } from './measure.ts';

declare const __SP_VERSION__: string;

const api = {
  version: __SP_VERSION__,
  breakpoints: scanBreakpoints,
  measure,
};

(window as unknown as { __stretchproof: typeof api }).__stretchproof = api;

export type DetectorApi = typeof api;
