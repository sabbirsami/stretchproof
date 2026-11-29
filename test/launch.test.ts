// Starting Chromium inside coding-agent sandboxes. Seen live on 2026-11-29 with Codex CLI 0.172.0
// (macOS seatbelt, `-s workspace-write`): Chromium aborts at launch because the sandbox denies
// bootstrap_check_in (MachPortRendezvousServer), whatever flags it gets; `--single-process` launches but
// cannot open a second page; with network access off every page load fails with net::ERR_ACCESS_DENIED.
// Codex marks those processes with CODEX_SANDBOX=seatbelt and CODEX_SANDBOX_NETWORK_DISABLED=1.
import { describe, expect, test } from 'vitest';
import { launchChromium, sandboxBlock } from '../src/sweep/launch.ts';
import { routeError } from '../src/sweep/runner.ts';

const fakeBrowser = { version: () => 'fake' } as never;

describe('launchChromium', () => {
  test('a missing browser is reported as not installed', async () => {
    const launcher = async () => {
      throw new Error("browserType.launch: Executable doesn't exist at /x/chrome-headless-shell");
    };
    await expect(launchChromium(launcher)).rejects.toThrow('Chromium is not installed for Playwright. Run: npx playwright install chromium');
  });

  test('a browser that will not start is not retried with fragile flags', async () => {
    let calls = 0;
    const launcher = async () => {
      calls++;
      throw new Error('browserType.launch: Target page, context or browser has been closed');
    };
    await expect(launchChromium(launcher)).rejects.toThrow(/Chromium could not start/);
    expect(calls).toBe(1);
  });

  test('a failure that is not a missing browser is never called "not installed"', async () => {
    const launcher = async () => {
      throw new Error('browserType.launch: Target page, context or browser has been closed\nlog lines');
    };
    const err = (await launchChromium(launcher).catch((e: Error) => e)) as Error;
    expect(err.message).not.toMatch(/not installed/);
    expect(err.message).toContain('Chromium could not start: browserType.launch: Target page, context or browser has been closed');
    expect(err.message).toMatch(/sandbox/);
  });
});

describe('sandboxBlock', () => {
  test('Codex seatbelt sandbox: the browser cannot run there at all', () => {
    const msg = sandboxBlock({ CODEX_SANDBOX: 'seatbelt' }, 'http://localhost:3000');
    expect(msg).toContain('http://localhost:3000');
    expect(msg).toMatch(/Chromium cannot run inside the Codex sandbox/);
    expect(msg).toMatch(/outside the sandbox/);
  });

  test('a sandbox with network off says so', () => {
    const msg = sandboxBlock({ CODEX_SANDBOX: 'landlock', CODEX_SANDBOX_NETWORK_DISABLED: '1' }, 'http://localhost:3000');
    expect(msg).toMatch(/network access turned off/);
    expect(msg).toContain('network_access = true');
  });

  test('says nothing outside such a sandbox', () => {
    expect(sandboxBlock({}, 'http://localhost:3000')).toBeNull();
  });

  // A command the user approved to run outside the sandbox keeps CODEX_SANDBOX_NETWORK_DISABLED=1 but
  // has no CODEX_SANDBOX (Codex 0.172.0, live 2026-11-29): it must be allowed to scan.
  test('says nothing for a command approved to run outside the sandbox', () => {
    expect(sandboxBlock({ CODEX_SANDBOX_NETWORK_DISABLED: '1' }, 'http://localhost:3000')).toBeNull();
  });
});

describe('routeError', () => {
  test('a connection refused by a sandbox says so', () => {
    const msg = routeError(new Error('page.goto: net::ERR_ACCESS_DENIED at http://localhost:4181/\nCall log'), {} as never);
    expect(msg).toContain('net::ERR_ACCESS_DENIED');
    expect(msg).toMatch(/sandbox/);
  });

  test('other errors keep their first line', () => {
    expect(routeError(new Error('page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:1/\nx'), {} as never)).toBe('page.goto: net::ERR_CONNECTION_REFUSED at http://localhost:1/');
  });
});

describe('scan inside the Codex macOS sandbox', () => {
  test('stops before launching the browser, with one actionable line', async () => {
    const { run } = await import('../src/cli/index.ts');
    const { captureIo } = await import('./helpers/io.ts');
    const io = captureIo();
    process.env.CODEX_SANDBOX = 'seatbelt';
    try {
      expect(await run(['scan', 'http://localhost:4999', '--no-save'], io)).toBe(2);
    } finally {
      delete process.env.CODEX_SANDBOX;
    }
    expect(io.stderr).toHaveLength(1);
    expect(io.stderr[0]).toMatch(/^stretchproof: Chromium cannot run inside the Codex sandbox/);
  });
});
