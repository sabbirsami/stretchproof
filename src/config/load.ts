import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { RuleId, Severity } from '../types.ts';
import { PRESETS, type Preset } from '../sweep/widths.ts';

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

const KNOWN_KEYS = new Set(['$schema', 'baseUrl', 'routes', 'maxRoutes', 'preset', 'minWidth', 'maxWidth', 'touchThreshold', 'settleMs', 'concurrency', 'failOn', 'ignore', 'disableRules', 'storageState']);
const FAIL_ON = ['error', 'warn', 'info', 'none'];
const posInt = (v: unknown) => Number.isInteger(v) && (v as number) > 0;
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every((s) => typeof s === 'string');

export interface ConfigReport {
  config: Config;
  /** Problems that make the config unusable. */
  errors: string[];
  /** Keys stretchproof does not know (typos, or options from a newer version). */
  unknown: string[];
}

export function validateConfig(raw: unknown): ConfigReport {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { config: {}, errors: ['config must be a JSON object'], unknown: [] };
  const c = raw as Record<string, unknown>;
  const errors: string[] = [];
  if (c.baseUrl !== undefined && !(typeof c.baseUrl === 'string' && /^https?:\/\/./.test(c.baseUrl))) errors.push('baseUrl must be an http(s) URL');
  if (c.routes !== undefined && !(strings(c.routes) && c.routes.every((r) => r.startsWith('/')))) errors.push('routes must be paths starting with "/"');
  if (c.maxRoutes !== undefined && !posInt(c.maxRoutes)) errors.push('maxRoutes must be a positive integer');
  if (c.preset !== undefined && !PRESETS.includes(c.preset as Preset)) errors.push(`preset must be one of ${PRESETS.join(', ')}`);
  for (const k of ['minWidth', 'maxWidth', 'touchThreshold', 'concurrency'] as const) {
    if (c[k] !== undefined && !posInt(c[k])) errors.push(`${k} must be a positive integer`);
  }
  if (c.settleMs !== undefined && !(Number.isInteger(c.settleMs) && (c.settleMs as number) >= 0)) errors.push('settleMs must be a non-negative integer');
  if (posInt(c.minWidth) && posInt(c.maxWidth) && (c.minWidth as number) > (c.maxWidth as number)) errors.push('minWidth must not exceed maxWidth');
  if (c.failOn !== undefined && !FAIL_ON.includes(c.failOn as string)) errors.push(`failOn must be one of ${FAIL_ON.join(', ')}`);
  if (c.ignore !== undefined && !strings(c.ignore)) errors.push('ignore must be an array of CSS selectors');
  if (c.disableRules !== undefined) {
    if (!strings(c.disableRules)) errors.push('disableRules must be an array of rule ids');
    else for (const r of c.disableRules) if (!ALL_RULES.includes(r as RuleId)) errors.push(`disableRules has unknown rule "${r}"`);
  }
  if (c.storageState !== undefined && typeof c.storageState !== 'string') errors.push('storageState must be a file path');
  return { config: c as Config, errors, unknown: Object.keys(c).filter((k) => !KNOWN_KEYS.has(k)) };
}

/** Reads and validates the project config without throwing. `found` is false when there is no config file. */
export function loadConfigReport(projectDir: string): ConfigReport & { found: boolean } {
  const path = join(projectDir, CONFIG_FILE);
  if (!existsSync(path)) return { config: {}, errors: [], unknown: [], found: false };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    return { config: {}, errors: [`not valid JSON (${(err as Error).message})`], unknown: [], found: true };
  }
  return { ...validateConfig(raw), found: true };
}

export function loadConfig(projectDir: string): Config {
  const r = loadConfigReport(projectDir);
  if (r.errors.length) throw new Error(`${CONFIG_FILE}: ${r.errors.join('; ')}`);
  return r.config;
}
