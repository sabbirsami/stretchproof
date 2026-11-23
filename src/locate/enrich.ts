import type { ScanResult } from '../types.ts';
import { listSourceFiles, relativize, searchSource } from './search.ts';
import { breakpointLabel, readTailwindBreakpoints } from './tailwind.ts';

/** Add source hints and breakpoint names to a scan result, using the project on disk. */
export function enrich(result: ScanResult, projectDir: string): ScanResult {
  const files = listSourceFiles(projectDir);
  const bps = readTailwindBreakpoints(projectDir, files);
  const cache = new Map<string, ReturnType<typeof searchSource>>();
  const issues = result.issues.map((issue) => {
    const dev = issue.source.map((h) => relativize(h, projectDir));
    let found = cache.get(issue.groupKey);
    if (!found) cache.set(issue.groupKey, (found = searchSource({ ...issue, source: dev }, files)));
    const seen = new Set(dev.map((h) => h.file).filter(Boolean));
    const source = [...dev, ...found.filter((h) => !seen.has(h.file))].slice(0, 3);
    return { ...issue, source, ...(bps ? { breakpoint: breakpointLabel(issue.ranges, bps) } : {}) };
  });
  return { ...result, issues };
}
