import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RuleId, Severity } from '../types.ts';
import type { Preset } from '../sweep/widths.ts';

export interface Config {
  baseUrl?: string;
  routes?: string[];
  maxRoutes?: number;
  preset?: Preset;
  minWidth?: number;
  maxWidth?: number;
  touchThreshold?: number;
  settleMs?: number;
  concurrency?: number;
  failOn?: Severity | 'none';
  /** Selectors to never report (third-party widgets, known exceptions). */
  ignore?: string[];
  /** Rules to skip entirely. */
  disableRules?: RuleId[];
  storageState?: string;
}

export const CONFIG_FILE = 'stretchproof.config.json';

export function loadConfig(projectDir: string): Config {
  const path = join(projectDir, CONFIG_FILE);
  if (!existsSync(path)) return {};
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as Config;
  } catch (err) {
    throw new Error(`${CONFIG_FILE}: ${(err as Error).message}`);
  }
}

export const ALL_RULES: RuleId[] = [
  'page-overflow',
  'offscreen-left',
  'content-cut-off',
  'viewport-meta',
  'text-overlap',
  'text-clipped',
  'target-size',
  'image-distortion',
  'fixed-coverage',
  'small-text',
];
