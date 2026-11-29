// Starting Chromium, and saying clearly when a coding agent's sandbox makes that impossible.
// Codex CLI 0.172.0 on macOS (seatbelt, workspace-write), checked live 2026-11-29: Chromium aborts at
// launch because the sandbox denies bootstrap_check_in (FATAL ... MachPortRendezvousServer ... Permission
// denied), whatever flags it gets; `--single-process` starts but cannot open a second page; and with
// network access off (the default) page loads fail with net::ERR_ACCESS_DENIED. Codex marks sandboxed
// processes with CODEX_SANDBOX=seatbelt (macOS) and, when network is off, CODEX_SANDBOX_NETWORK_DISABLED=1.
import { chromium, type Browser, type LaunchOptions } from 'playwright';

export class ChromiumLaunchError extends Error {}

type Launcher = (opts?: LaunchOptions) => Promise<Browser>;

const firstLine = (err: unknown) => String((err as Error)?.message ?? err).split('\n')[0];

/** Launch Chromium. Only a missing executable is reported as "not installed". */
export async function launchChromium(launcher: Launcher = (o) => chromium.launch(o)): Promise<Browser> {
  try {
    return await launcher();
  } catch (err) {
    if (/Executable doesn't exist/.test(firstLine(err))) {
      throw new ChromiumLaunchError('Chromium is not installed for Playwright. Run: npx playwright install chromium');
    }
    throw new ChromiumLaunchError(
      `Chromium could not start: ${firstLine(err)}. If this runs inside a coding agent's sandbox, run the command outside the sandbox; on Linux, install system libraries with: npx playwright install --with-deps chromium`,
    );
  }
}

/** Why the browser cannot scan `url` from this process, or null. Only Codex announces its sandbox. */
export function sandboxBlock(env: NodeJS.ProcessEnv, url: string): string | null {
  if (env.CODEX_SANDBOX === 'seatbelt') {
    return `Chromium cannot run inside the Codex sandbox on macOS (it blocks the system services the browser needs), so stretchproof cannot scan ${url} from here. Run this command outside the sandbox: Codex asks you to approve that.`;
  }
  if (env.CODEX_SANDBOX && env.CODEX_SANDBOX_NETWORK_DISABLED === '1') {
    return `the Codex sandbox has network access turned off, so the browser cannot load ${url}. Run this command outside the sandbox (Codex asks you to approve it), or set network_access = true under [sandbox_workspace_write] in ~/.codex/config.toml.`;
  }
  return null;
}
