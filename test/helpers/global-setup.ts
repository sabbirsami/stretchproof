import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

// Runs once before any test file.
//  - Fails fast with the fix when Playwright's Chromium is missing (a fresh clone), instead of
//    dozens of "Executable doesn't exist" failures.
//  - Points every temp directory (os.tmpdir() reads TMPDIR on POSIX, TEMP/TMP on Windows) at one
//    folder for this run, inherited by test workers and the hook processes they spawn, and removes
//    it afterwards, so tests never leave temp folders behind.
//  - Builds the browser detector bundle.
export default async function setup() {
  try {
    const browser = await chromium.launch();
    await browser.close();
  } catch (err) {
    throw new Error(`Playwright Chromium could not start. Run: npx playwright install chromium (Linux: add --with-deps)\n${(err as Error).message.split('\n')[0]}`);
  }

  const runTmp = mkdtempSync(join(tmpdir(), 'stretchproof-test-'));
  const saved = { TMPDIR: process.env.TMPDIR, TEMP: process.env.TEMP, TMP: process.env.TMP };
  process.env.TMPDIR = process.env.TEMP = process.env.TMP = runTmp;

  // @ts-ignore - plain ESM build script
  const { buildDetector } = await import('../../scripts/build.mjs');
  await buildDetector();

  return () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    rmSync(runTmp, { recursive: true, force: true, maxRetries: 3 });
  };
}
