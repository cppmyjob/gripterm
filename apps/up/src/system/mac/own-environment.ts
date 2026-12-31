import { randomUUID } from 'node:crypto';
import { ask } from '../../programs/ask';
import type { FullEnv } from '../../programs/environment';

/** Where agents and git usually are, when the shell of the person does not tell. */
const USUAL = ['/opt/homebrew/bin', '/usr/local/bin'];
const LONGEST_MS = 10_000;
/** The Terminal of the Mac does the same. Without it a program takes every letter for one of the English ones. */
const LETTERS = { LANG: 'en_US.UTF-8' };
/** Of this one shell, and not of the person. */
const OF_THE_SHELL: ReadonlySet<string> = new Set(['_', 'PWD', 'OLDPWD', 'SHLVL', 'TERM', 'GRIPTERM_MARK', 'GRIPTERM_NODE']);
const TELL = '"$GRIPTERM_NODE" -e "process.stdout.write(process.env.GRIPTERM_MARK + JSON.stringify(process.env) + process.env.GRIPTERM_MARK)"';

/** Whatever a shell prints at its start stands around it. */
function between(said: string, mark: string): FullEnv | null {
  try {
    return JSON.parse(said.split(mark)[1] ?? '') as FullEnv;
  } catch {
    return null;
  }
}

function usual(env: FullEnv): FullEnv {
  const { PATH: folders = '', HOME: home } = env;
  return { ...LETTERS, ...env, PATH: [...USUAL, ...(home === undefined ? [] : [`${home}/.local/bin`]), folders].join(':') };
}

/** A program that was clicked knows four folders of the Mac and nothing of the person. Their own shell knows it all. */
export async function ownEnvironment(env: FullEnv): Promise<FullEnv> {
  const mark = randomUUID();
  const said = await ask({ file: env.SHELL ?? '/bin/zsh', args: ['-ilc', TELL], folder: env.HOME ?? '/', env: { ...env, TERM: 'dumb', GRIPTERM_MARK: mark, GRIPTERM_NODE: process.execPath } }, LONGEST_MS);
  const found = between(said ?? '', mark);
  return found === null ? usual(env) : { ...LETTERS, ...env, ...Object.fromEntries(Object.entries(found).filter(([name]) => !OF_THE_SHELL.has(name))) };
}
