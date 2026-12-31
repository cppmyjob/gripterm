import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { tellAll } from './keep';

type Env = Readonly<Record<string, string | undefined>>;

/** Where agents and git usually are, when the shell of the person does not tell. */
const USUAL = ['/opt/homebrew/bin', '/usr/local/bin'];
const LONGEST_MS = 10_000;
/** The Terminal of the Mac does the same. Without it a program takes every letter for one of the English ones. */
const LETTERS = { LANG: 'en_US.UTF-8' };
/** So that what many have in their profile neither asks whether it may fetch a new version nor opens a screen of its own. */
const QUIET = { TERM: 'dumb', DISABLE_AUTO_UPDATE: 'true', ZSH_TMUX_AUTOSTART: 'false', ZSH_TMUX_AUTOSTARTED: 'true' };
/** Of this one shell, and not of the person. */
const OF_THE_SHELL: ReadonlySet<string> = new Set(['_', 'PWD', 'OLDPWD', 'SHLVL', 'GRIPTERM_NODE', ...Object.keys(QUIET)]);
/** The mark stands around the answer and may not stand in it. */
const TELL = '"$GRIPTERM_NODE" -e "const mark = process.env.GRIPTERM_MARK; delete process.env.GRIPTERM_MARK; process.stdout.write(mark + JSON.stringify(process.env) + mark)"';

/** What the shell prints between two marks. What its profile prints stands around them, and what that has started may hold the line for long: so it is over with the second mark. */
async function between(mark: string, file: string, env: Env): Promise<string> {
  return await new Promise((resolve) => {
    // In a group of its own, and whoever reads there finds nothing: nobody types.
    const shell = spawn(file, ['-ilc', TELL], { cwd: env.HOME ?? '/', env, detached: true, stdio: ['ignore', 'pipe', 'ignore'] });
    let said = '';
    const over = (): void => {
      clearTimeout(longest);
      shell.stdout.destroy();
      resolve(said.split(mark)[1] ?? '');
    };
    const longest = setTimeout(() => {
      if (shell.pid !== undefined) tellAll([-shell.pid], 'SIGKILL');
      over();
    }, LONGEST_MS);
    shell.stdout.on('data', (piece: Buffer) => {
      said += piece.toString();
      if (said.lastIndexOf(mark) > said.indexOf(mark)) over();
    });
    shell.once('error', over).once('close', over);
  });
}

function read(words: string): Env | null {
  try {
    return JSON.parse(words) as Env;
  } catch {
    return null;
  }
}

function usual(env: Env): Env {
  const { PATH: folders = '', HOME: home } = env;
  return { ...LETTERS, ...env, PATH: [...USUAL, ...(home === undefined ? [] : [`${home}/.local/bin`]), folders].join(':') };
}

/** A program that was clicked knows four folders of the Mac and nothing of the person. Their own shell knows it all. */
export async function ownEnvironment(env: Env): Promise<Env> {
  const mark = randomUUID();
  const found = read(await between(mark, env.SHELL ?? '/bin/zsh', { ...env, ...QUIET, GRIPTERM_MARK: mark, GRIPTERM_NODE: process.execPath }));
  return found === null ? usual(env) : { ...LETTERS, ...env, ...Object.fromEntries(Object.entries(found).filter(([name]) => !OF_THE_SHELL.has(name))) };
}
