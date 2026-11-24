import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

let cached: string | undefined;

/** Source of the in-page detector bundle (dist/detector.js). */
export function detectorSource(): string {
  if (cached) return cached;
  const candidates = [new URL('./detector.js', import.meta.url), new URL('../../dist/detector.js', import.meta.url)];
  for (const url of candidates) {
    const path = fileURLToPath(url);
    if (existsSync(path)) return (cached = readFileSync(path, 'utf8'));
  }
  throw new Error('stretchproof detector bundle not found; reinstall stretchproof, or run `npm run build` in a checkout');
}
