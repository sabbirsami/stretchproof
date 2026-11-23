import type { RuleId, Severity, SourceHint } from './shared/types.ts';
import type { Preset } from './sweep/widths.ts';

export type { RawFinding, RuleId, Severity, SourceHint } from './shared/types.ts';

export interface Issue {
  /** Identity of this issue on this route: rule + route + structural path. */
  fingerprint: string;
  /** Identity across routes: rule + structural path + text (shared components). */
  groupKey: string;
  rule: RuleId;
  severity: Severity;
  route: string;
  message: string;
  selector: string;
  structural: string;
  domPath: string;
  tag: string;
  classes: string[];
  text: string;
  /** Inclusive width ranges (px) where the issue was measured. */
  ranges: Array<[number, number]>;
  widths: number[];
  worstWidth: number;
  evidence: Record<string, string | number | boolean>;
  hints: string[];
  source: SourceHint[];
  count?: number;
  related?: string;
  /** Project breakpoint wording, e.g. "below md". */
  breakpoint?: string;
  /** Path of the annotated screenshot, relative to the output directory. */
  screenshot?: string;
  /** Set when the issue is in the committed baseline or accepted list. */
  known?: 'baseline' | 'accepted';
}

export interface RouteResult {
  route: string;
  url: string;
  widths: number[];
  flips: number[];
  durationMs: number;
  error?: string;
  /** Widths where the page was zoomed or laid out wider than the viewport. */
  unreliableWidths?: number[];
}

export interface ScanSummary {
  error: number;
  warn: number;
  info: number;
  routes: number;
  widths: number;
}

export interface ScanResult {
  schemaVersion: 1;
  tool: { name: 'stretchproof'; version: string };
  baseUrl: string;
  preset: Preset;
  range: [number, number];
  touchThreshold: number;
  startedAt: string;
  durationMs: number;
  routes: RouteResult[];
  issues: Issue[];
  summary: ScanSummary;
}

export const SEVERITY_RANK: Record<Severity, number> = { error: 3, warn: 2, info: 1 };
