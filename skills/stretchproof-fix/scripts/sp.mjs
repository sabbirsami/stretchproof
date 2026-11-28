#!/usr/bin/env node
// Resolve and run the stretchproof CLI from a skill, plugin or hook. Plain Node, no dependencies.
// Order: $STRETCHPROOF_BIN, the nearest node_modules/stretchproof, a global install on PATH, then npx.
// STRETCHPROOF_NO_INSTALL=1 (hooks set it) never downloads anything.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const CLI_RANGE = '^0.1';

/** Caret ranges only (`^M.m` or `^M.m.p`), which is all this project uses. Prereleases never match. */
export function satisfies(version, range = CLI_RANGE) {
  const v = /^(\d+)\.(\d+)\.(\d+)$/.exec(version ?? '');
  const r = /^\^(\d+)\.(\d+)(?:\.(\d+))?$/.exec(range);
  if (!v || !r) return false;
  const [M, m, p] = v.slice(1).map(Number);
  const [RM, Rm, Rp] = r.slice(1).map((x) => Number(x ?? 0));
  if (RM > 0) return M === RM && (m > Rm || (m === Rm && p >= Rp));
  return M === 0 && m === Rm && p >= Rp;
}

function fromPackageDir(pkgDir, via) {
  const entry = join(pkgDir, 'dist', 'cli.js');
  if (!existsSync(entry)) return null;
  let version;
  try {
    version = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')).version;
  } catch {
    version = undefined;
  }
  return { cmd: process.execPath, pre: [entry], via, entry, version, compatible: satisfies(version) };
}

function onPath(env, platform) {
  const dirs = (env.PATH ?? env.Path ?? '').split(platform === 'win32' ? ';' : ':').filter(Boolean);
  for (const dir of dirs) {
    if (platform === 'win32') {
      // npm's Windows shim sits next to the package: <prefix>\stretchproof.cmd, <prefix>\node_modules\stretchproof.
      if (existsSync(join(dir, 'stretchproof.cmd'))) {
        const hit = fromPackageDir(join(dir, 'node_modules', 'stretchproof'), 'path');
        if (hit) return hit;
      }
      continue;
    }
    const bin = join(dir, 'stretchproof');
    if (!existsSync(bin)) continue;
    try {
      const real = realpathSync(bin);
      if (real.endsWith(join('dist', 'cli.js'))) {
        const hit = fromPackageDir(dirname(dirname(real)), 'path');
        if (hit) return hit;
      }
    } catch {
      // unreadable link: keep looking
    }
  }
  return null;
}

export function resolveCli(cwd, env = process.env, platform = process.platform) {
  if (env.STRETCHPROOF_BIN) {
    return { cmd: process.execPath, pre: [env.STRETCHPROOF_BIN], via: 'STRETCHPROOF_BIN', entry: env.STRETCHPROOF_BIN, compatible: true };
  }
  for (let dir = cwd; ; dir = dirname(dir)) {
    const hit = fromPackageDir(join(dir, 'node_modules', 'stretchproof'), 'project');
    if (hit) return hit;
    if (dirname(dir) === dir) break;
  }
  const global = onPath(env, platform);
  if (global) return global;
  const spec = `stretchproof@${CLI_RANGE}`;
  const pre = env.STRETCHPROOF_NO_INSTALL ? ['--no-install', spec] : ['-y', spec];
  const via = env.STRETCHPROOF_NO_INSTALL ? 'npx-cache' : 'npx';
  if (platform !== 'win32') return { cmd: 'npx', pre, via, compatible: true };
  // Windows: run npm's npx-cli.js with node directly, so no shell parses the arguments.
  const npxCli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npx-cli.js');
  if (existsSync(npxCli)) return { cmd: process.execPath, pre: [npxCli, ...pre], via, compatible: true };
  return { cmd: 'npx.cmd', pre, via, compatible: true, shell: true };
}

const UNSAFE_FOR_CMD = /["%!^&|<>\r\n]/;

/** False when cmd.exe would parse these arguments (the Windows npx.cmd fallback) and one could run a command. */
export function safeForCli(cli, args) {
  return !cli.shell || !args.some((a) => UNSAFE_FOR_CMD.test(String(a)));
}

export function run(args, cwd, env = process.env) {
  const cli = resolveCli(cwd, env);
  if (!cli.compatible) {
    process.stderr.write(
      `stretchproof: found ${cli.version ?? 'an unknown version'} at ${cli.entry}, but this skill expects ${CLI_RANGE}. Install a matching version: npm i -D stretchproof@${CLI_RANGE}\n`,
    );
  }
  if (!safeForCli(cli, args)) {
    process.stderr.write('stretchproof: an argument contains characters cmd.exe would interpret; install stretchproof in the project (npm i -D stretchproof) and retry.\n');
    return 2;
  }
  const r = spawnSync(cli.cmd, [...cli.pre, ...args], { stdio: 'inherit', cwd, shell: Boolean(cli.shell) });
  if (r.error) {
    process.stderr.write(`stretchproof: could not start the CLI (${r.error.message}). Run "npx stretchproof doctor" or see https://github.com/sabbirsami/stretchproof/blob/main/docs/TROUBLESHOOTING.md.\n`);
    return 2;
  }
  return r.status ?? 2;
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && fileURLToPath(import.meta.url) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
})();

if (isMain) {
  const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
  const args = process.argv.slice(2);
  if (args[0] === '--which') {
    const cli = resolveCli(cwd);
    console.log(`${cli.via} ${cli.entry ?? [cli.cmd, ...cli.pre].join(' ')} ${cli.version ?? '-'} ${cli.compatible ? 'compatible' : 'INCOMPATIBLE'}`);
    process.exit(0);
  }
  process.exitCode = run(args, cwd);
}
