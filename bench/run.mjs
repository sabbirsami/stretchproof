#!/usr/bin/env node
// Benchmark: recall on planted bugs, false positives on control pages.
// Usage: npm run bench  (builds first). Exits 1 if recall < 90% or any control finding.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const site = join(here, 'site');
const manifest = JSON.parse(readFileSync(join(site, 'BUGS.json'), 'utf8'));
const types = { '.html': 'text/html', '.css': 'text/css', '.png': 'image/png' };

const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\.\./g, '');
  try {
    const body = readFileSync(join(site, path === '/' ? 'control-home.html' : path));
    res.writeHead(200, { 'content-type': types[extname(path)] ?? 'text/html' });
    res.end(body);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}`;

const pages = [...new Set(manifest.planted.map((b) => b.page)), ...manifest.controls];
const cli = join(here, '..', 'dist', 'cli.js');
const preset = process.argv.includes('--quick') ? 'quick' : 'standard';
const out = await new Promise((resolve, reject) => {
  const child = spawn(process.execPath, [cli, 'scan', url, '--routes', pages.join(','), '--preset', preset, '--format', 'json', '--fail-on', 'none', '--no-save', '--project', site]);
  let stdout = '';
  child.stdout.on('data', (d) => (stdout += d));
  child.stderr.pipe(process.stderr);
  child.on('close', (code) => (code === 0 ? resolve(stdout) : reject(new Error(`scan exited ${code}`))));
});
server.close();
const result = JSON.parse(out);

const hits = manifest.planted.map((bug) => {
  const found = result.issues.find(
    (i) => i.route === bug.page && i.rule === bug.rule && i.severity !== 'info' && (i.selector + ' ' + i.classes.join(' ')).includes(bug.match),
  );
  return { ...bug, found: Boolean(found), ranges: found?.ranges ?? null };
});
const controlFindings = result.issues.filter((i) => manifest.controls.includes(i.route) && i.severity !== 'info');
const recall = hits.filter((h) => h.found).length / hits.length;

for (const h of hits) console.log(`${h.found ? '✓' : '✗'} ${h.id} ${h.rule.padEnd(16)} ${h.page.padEnd(14)} ${h.note}${h.ranges ? `  [${h.ranges.map((r) => r.join('–')).join(', ')}]` : ''}`);
for (const f of controlFindings) console.log(`! control finding ${f.route} ${f.rule} ${f.selector}: ${f.message}`);
const plantedPages = new Set(manifest.planted.map((b) => b.page));
const extra = result.issues.filter((i) => plantedPages.has(i.route) && i.severity !== 'info' && !hits.some((h) => h.found && h.page === i.route && h.rule === i.rule && (i.selector + ' ' + i.classes.join(' ')).includes(h.match)));
for (const e of extra) console.log(`? unplanned finding ${e.route} ${e.rule} ${e.selector}: ${e.message}`);

const summary = {
  date: result.startedAt.slice(0, 10),
  version: result.tool.version,
  preset,
  planted: hits.length,
  detected: hits.filter((h) => h.found).length,
  recall: Math.round(recall * 1000) / 10,
  controlFindings: controlFindings.length,
  unplannedFindings: extra.length,
  widths: result.summary.widths,
  durationMs: result.durationMs,
};
console.log(`\nrecall ${summary.detected}/${summary.planted} (${summary.recall}%) · control-page findings ${summary.controlFindings} · unplanned findings on bug pages ${summary.unplannedFindings} · ${summary.widths} widths · ${(summary.durationMs / 1000).toFixed(1)}s`);
mkdirSync(join(here, 'results'), { recursive: true });
writeFileSync(join(here, 'results', 'latest.json'), `${JSON.stringify({ summary, hits, controlFindings: controlFindings.map((f) => ({ route: f.route, rule: f.rule, selector: f.selector, message: f.message })) }, null, 2)}\n`);
process.exit(recall >= 0.9 && controlFindings.length === 0 ? 0 : 1);
