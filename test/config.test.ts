import { expect, test } from 'vitest';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { validateConfig } from '../src/config/load.ts';
import { run } from '../src/cli/index.ts';
import { captureIo } from './helpers/io.ts';

test('accepts a full valid config', () => {
  const r = validateConfig({ baseUrl: 'http://localhost:3000', routes: ['/'], preset: 'quick', minWidth: 320, maxWidth: 1920, ignore: ['#chat'], disableRules: ['small-text'], failOn: 'warn', storageState: 'auth.json', settleMs: 0 });
  expect(r.errors).toEqual([]);
  expect(r.unknown).toEqual([]);
});

test('lists every problem and unknown key', () => {
  const r = validateConfig({ baseUrl: 'localhost', routes: ['about'], preset: 'huge', minWidth: -1, disableRules: ['nope'], failOn: 'fatal', extra: 1 });
  expect(r.errors).toEqual([
    'baseUrl must be an http(s) URL',
    'routes must be paths starting with "/"',
    'preset must be one of quick, standard, deep',
    'minWidth must be a positive integer',
    'failOn must be one of error, warn, info, none',
    'disableRules has unknown rule "nope"',
  ]);
  expect(r.unknown).toEqual(['extra']);
});

test('rejects a non-object and an inverted width range', () => {
  expect(validateConfig([]).errors).toEqual(['config must be a JSON object']);
  expect(validateConfig({ minWidth: 800, maxWidth: 400 }).errors).toEqual(['minWidth must not exceed maxWidth']);
});

test('scan reports an invalid config as a usage error (exit 2)', async () => {
  const io = captureIo();
  writeFileSync(join(io.cwd, 'stretchproof.config.json'), JSON.stringify({ baseUrl: 'http://localhost:1', preset: 'huge' }));
  expect(await run(['scan'], io)).toBe(2);
  expect(io.stderr.join('\n')).toMatch(/stretchproof\.config\.json: preset must be one of/);
});
