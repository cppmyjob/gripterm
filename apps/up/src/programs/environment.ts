import path from 'node:path';
import type { EnvChange } from '@gripterm/core';

type Env = Readonly<Record<string, string | undefined>>;
export type FullEnv = Readonly<Record<string, string>>;

/** A package manager leaves this when it starts a script. */
const STARTED_BY_SCRIPT = 'npm_lifecycle_event';
/** What pnpm adds to a script. An agent would hand it on to the projects it works in, where it means something else. */
const ADDED = /^(?:INIT_CWD|NODE|PNPM_SCRIPT_SRC_DIR|npm_(?:command|config_(?:node_gyp|user_agent)|execpath|lifecycle_\w+|node_execpath|package_\w+)|pnpm_config_verify_deps_before_run)$/u;

/** What an editor leaves in its terminals: its version, and how Windows is to treat the editor itself. A browser that finds the second one leaves its first process at once, and nobody knows any more when its window ends. */
const OF_AN_EDITOR: ReadonlySet<string> = new Set(['TERM_PROGRAM_VERSION', '__COMPAT_LAYER']);

/** Its own folder of tools goes first, so an agent in another project would find our compiler instead of its own. */
function withoutOurTools(value: string, script: Env, separator: string): string {
  const ours = [script.INIT_CWD, script.PNPM_SCRIPT_SRC_DIR].map((folder) => `${(folder ?? '').replaceAll('\\', '/')}/node_modules/.bin`);
  return value.split(separator).filter((entry) => {
    const plain = entry.replaceAll('\\', '/');
    return !ours.includes(plain) && !plain.endsWith('/node-gyp-bin');
  }).join(separator);
}

/** The environment every terminal and the window start from: the person's own, as if they had opened the terminal by hand. */
export function ownEnvironment(env: Env, separator = path.delimiter): FullEnv {
  const byScript = env[STARTED_BY_SCRIPT] !== undefined;
  const own = Object.entries(env)
    .filter((entry): entry is [string, string] => entry[1] !== undefined && !OF_AN_EDITOR.has(entry[0]) && !(byScript && ADDED.test(entry[0])))
    .map(([name, value]) => [name, byScript && name.toUpperCase() === 'PATH' ? withoutOurTools(value, env, separator) : value]);
  return { ...Object.fromEntries(own) as FullEnv, TERM_PROGRAM: 'gripterm', COLORTERM: 'truecolor' };
}

/** Windows does not tell `Path` from `PATH`. Two of them in one environment and nobody knows which one counts. */
export function changed(env: FullEnv, change: EnvChange, anyCase = process.platform === 'win32'): FullEnv {
  const result = { ...env };
  for (const [name, value] of Object.entries(change)) {
    const known = anyCase ? Object.keys(result).find((other) => other.toUpperCase() === name.toUpperCase()) ?? name : name;
    if (value === null) Reflect.deleteProperty(result, known);
    else result[known] = value;
  }
  return result;
}
