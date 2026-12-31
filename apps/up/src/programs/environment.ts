import path from 'node:path';
import type { EnvChange } from '@gripterm/core';
import { here } from '../system/here';

type Env = Readonly<Record<string, string | undefined>>;
export type FullEnv = Readonly<Record<string, string>>;

/** A package manager leaves this when it starts a script. */
const STARTED_BY_SCRIPT = 'npm_lifecycle_event';
/** What pnpm adds to a script. An agent would hand it on to the projects it works in, where it means something else. */
const ADDED = /^(?:INIT_CWD|NODE|PNPM_SCRIPT_SRC_DIR|npm_(?:command|config_(?:node_gyp|user_agent)|execpath|lifecycle_\w+|node_execpath|package_\w+)|pnpm_config_verify_deps_before_run)$/u;

/** What an editor leaves in its terminals: its version, and how Windows is to treat the editor itself. A browser that finds the second one leaves its first process at once, and nobody knows any more when its window ends. */
const OF_AN_EDITOR: ReadonlySet<string> = new Set(['TERM_PROGRAM_VERSION', '__COMPAT_LAYER']);

/** What our terminal can do and what it is called. A shortcut starts us without any of that, and an agent that hears nothing takes it for an old console and draws other signs. */
const THIS_TERMINAL = { TERM: 'xterm-256color', TERM_PROGRAM: 'gripterm', COLORTERM: 'truecolor' };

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
  return { ...Object.fromEntries(own) as FullEnv, ...THIS_TERMINAL };
}

const PROXY = /^(?:all|https?)_proxy$/iu;
const PAST_IT = /^no_proxy$/iu;
const THIS_COMPUTER = '127.0.0.1';

/**
 * What lets the programs there reach this computer itself although the environment names a
 * proxy. Without one nothing is added: this name alone makes some of them forget the proxy
 * that Windows has.
 */
export function pastTheProxy(env: FullEnv): EnvChange {
  const names = Object.keys(env);
  if (!names.some((name) => PROXY.test(name))) return {};
  const known = names.filter((name) => PAST_IT.test(name));
  return Object.fromEntries((known.length === 0 ? ['NO_PROXY'] : known).map((name) => {
    const others = (env[name] ?? '').split(',').map((one) => one.trim()).filter((one) => one !== '');
    return [name, [...others, ...(others.includes('*') || others.includes(THIS_COMPUTER) ? [] : [THIS_COMPUTER])].join(',')];
  }));
}

/** Windows does not tell `Path` from `PATH`. Two of them in one environment and nobody knows which one counts. */
export function changed(env: FullEnv, change: EnvChange, anyCase = here.anyCase): FullEnv {
  const result = { ...env };
  for (const [name, value] of Object.entries(change)) {
    const known = anyCase ? Object.keys(result).find((other) => other.toUpperCase() === name.toUpperCase()) ?? name : name;
    if (value === null) Reflect.deleteProperty(result, known);
    else result[known] = value;
  }
  return result;
}
