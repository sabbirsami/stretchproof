// Types shared by the in-page detector and the Node side.

export type Severity = 'error' | 'warn' | 'info';

export type RuleId =
  | 'page-overflow'
  | 'offscreen-left'
  | 'content-cut-off'
  | 'viewport-meta'
  | 'text-overlap'
  | 'text-clipped'
  | 'target-size'
  | 'image-distortion'
  | 'fixed-coverage'
  | 'small-text';

export interface SourceHint {
  via: 'react' | 'vue' | 'svelte' | 'astro' | 'search';
  file?: string;
  line?: number;
  component?: string;
  score?: number;
}

/** One rule violation measured at one width. */
export interface RawFinding {
  rule: RuleId;
  severity: Severity;
  message: string;
  /** Readable selector with stable classes; display only. */
  selector: string;
  /** Class-independent structural path used for identity. */
  structural: string;
  /** Unique, queryable path used for re-checks and screenshots. */
  domPath: string;
  tag: string;
  classes: string[];
  text: string;
  /** Magnitude used to pick the worst width (e.g. overflow px). */
  metric: number;
  evidence: Record<string, string | number | boolean>;
  hints: string[];
  source: SourceHint[];
  /** Number of children merged into this finding, when promoted to a parent. */
  count?: number;
  /** Readable selector of the other element involved (text overlap). */
  related?: string;
}

export interface MeasureOptions {
  touch: boolean;
  rules?: RuleId[];
  maxPerRule?: number;
  /** CSS selectors whose elements (and descendants) are never reported. */
  ignore?: string[];
}

export interface Measurement {
  clientWidth: number;
  clientHeight: number;
  scrollWidth: number;
  scale: number;
  findings: RawFinding[];
}

export interface ViewportMetaStatus {
  present: boolean;
  content: string;
  deviceWidth: boolean;
  fixedWidth: number | null;
  blocksZoom: boolean;
}

export interface BreakpointScan {
  /** First widths (px) at which some width media condition flips. */
  flips: number[];
  /** Stylesheets whose rules could not be read (cross-origin). */
  crossOrigin: string[];
}
