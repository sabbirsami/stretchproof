#!/usr/bin/env node
// Builds the in-page detector (IIFE) and the Node CLI (ESM) with esbuild.
import { build } from 'esbuild';
import { readFileSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
const define = { __SP_VERSION__: JSON.stringify(pkg.version) };

export async function buildDetector(outfile = 'dist/detector.js') {
  await build({
    entryPoints: ['src/browser/index.ts'],
    bundle: true,
    format: 'iife',
    target: 'chrome120',
    outfile,
    define,
    logLevel: 'warning',
  });
}

export async function buildCli() {
  await build({
    entryPoints: { cli: 'src/cli/index.ts' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    outdir: 'dist',
    external: ['playwright', 'playwright-core'],
    banner: { js: '#!/usr/bin/env node' },
    define,
    logLevel: 'warning',
  });
}

// Compare real paths: argv[1] keeps symlinks and Windows separators that import.meta.url does not.
if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await buildDetector();
  await buildCli();
  console.log(`built stretchproof ${pkg.version}`);
}
