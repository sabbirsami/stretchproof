import { afterAll, beforeAll, expect, test } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';
import { FIXTURES, serveDir, type StaticServer } from './helpers/server.ts';

let server: StaticServer;
beforeAll(async () => {
  server = await serveDir(FIXTURES);
});
afterAll(async () => {
  await server?.close();
});

type Check = { name: string; status: string; detail: string };
const byName = (checks: Check[], name: string) => checks.find((c) => c.name === name);

test('passes in a healthy project', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ baseUrl: server.url }));
  expect(await run(['doctor', '--format', 'json'], io)).toBe(0);
  const checks = JSON.parse(io.stdout.join('\n')) as Check[];
  expect(byName(checks, 'node')?.status).toBe('ok');
  expect(byName(checks, 'chromium')?.status).toBe('ok');
  expect(byName(checks, 'config')?.status).toBe('ok');
  expect(byName(checks, 'server')?.status).toBe('ok');
  expect(byName(checks, 'state-dir')?.status).toBe('ok');
});

test('fails on an invalid config and says why', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ preset: 'huge' }));
  expect(await run(['doctor'], io)).toBe(1);
  expect(io.stdout.join('\n')).toMatch(/config: preset must be one of/);
});

test('an unreachable server and unknown keys are warnings, not failures', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ colour: 'blue' }));
  expect(await run(['doctor', 'http://127.0.0.1:9', '--format', 'json'], io)).toBe(0);
  const checks = JSON.parse(io.stdout.join('\n')) as Check[];
  expect(byName(checks, 'server')?.status).toBe('warn');
  expect(byName(checks, 'config')).toMatchObject({ status: 'warn', detail: 'unknown key(s): colour' });
});

test('a broken baseline file fails', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.baseline.json'), '{oops');
  expect(await run(['doctor', 'http://127.0.0.1:9'], io)).toBe(1);
  expect(io.stdout.join('\n')).toMatch(/stretchproof\.baseline\.json/);
});

test('leaves no files behind', async () => {
  const io = captureIo();
  await run(['doctor', 'http://127.0.0.1:9'], io);
  const { readdirSync } = await import('node:fs');
  expect(readdirSync(io.cwd)).toEqual([]);
});
