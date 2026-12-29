import { type NotNow, lastPart } from '@gripterm/core';
import type { FullEnv } from '../programs/environment';
import type { Login } from '../system/tortoise';
import { type Git, goingEnvironment } from './git';

/** One way to a server, by the environment git gets for it. */
export interface Way {
  /** Whose it is, for the words when it leads nowhere. */
  readonly whose: string;
  readonly env: FullEnv;
}

interface World {
  readonly git: Git;
  /** The environment of the person. */
  readonly env: FullEnv;
  readonly login: () => Promise<Login | null>;
}

/** Where somebody goes, and what for. */
interface Goal {
  readonly root: string;
  readonly server: string;
  readonly branch: string;
  readonly what: 'fetch' | 'push';
}

/** A server that is reached by a program which logs in: `ssh://`, or a name, a colon and a path. A drive of Windows has one letter. */
const OVER_SSH = /^(?:ssh:\/\/|git\+ssh:\/\/|(?:[^\s/@:]+@)?[^\s/@:]{2,}:(?!\/\/))/iu;
const FIRST_WORD = /^\s*(?:"([^"]+)"|'([^']+)'|(\S+))/u;
const PLINK = /plink/iu;

/** As the shell of git reads it. */
const quoted = (file: string): string => `"${file.replaceAll('\\', '/').replaceAll(/[$`]/gu, '\\$&')}"`;
const settingOf = async (git: Git, root: string, name: string): Promise<string> => { const said = await git.text(root, ['config', '--get', name]); return typeof said === 'string' ? said.trim() : ''; };
const nameOf = (command: string): string => { const [, one, other, plain] = FIRST_WORD.exec(command) ?? []; return lastPart(one ?? other ?? plain ?? '').toLowerCase().replace(/\.exe$/u, ''); };

/** The command git itself would take. A whole command goes before the name of a program, and what is set for this moment before what is written down. */
async function sshOf({ git, env }: World, root: string): Promise<string> {
  const [now, written] = [env.GIT_SSH_COMMAND ?? '', await settingOf(git, root, 'core.sshCommand')];
  const program = env.GIT_SSH === undefined ? 'ssh' : quoted(env.GIT_SSH);
  return now || written || program;
}

/** The git of the person, only that nobody asks in a console that is not there: some would wait in it for ever. */
async function own(world: World, root: string): Promise<Way> {
  const command = await sshOf(world, root);
  // Another program than OpenSSH does not know this word, and speaks to the person in a window of its own.
  const batch = nameOf(command) === 'ssh' ? { GIT_SSH_COMMAND: `${command} -o BatchMode=yes`, GIT_SSH_VARIANT: 'ssh' } : {};
  return { whose: 'git', env: { ...goingEnvironment(world.env), ...batch } };
}

/** As TortoiseGit would go there, with the key it has written down for this server. What is sent may go to another address. */
async function ofTortoiseGit({ git, env, login }: World, { root, server, what }: Goal): Promise<Way | null> {
  const address = await git.text(root, ['remote', 'get-url', ...what === 'push' ? ['--push'] : [], server]);
  const found = typeof address === 'string' && OVER_SSH.test(address.trim()) ? await login() : null;
  if (found === null) return null;
  const { program, asks } = found;
  const base = { ...goingEnvironment(env), GIT_SSH_COMMAND: quoted(program) };
  if (!PLINK.test(program)) return { whose: 'TortoiseGit', env: { ...base, GIT_SSH_VARIANT: 'ssh', SSH_ASKPASS: asks, SSH_ASKPASS_REQUIRE: 'force', DISPLAY: env.DISPLAY ?? ':0' } };
  const key = await settingOf(git, root, `remote.${server}.puttykeyfile`);
  return { whose: 'TortoiseGit', env: { ...base, GIT_SSH_VARIANT: 'tortoiseplink', ...key === '' ? {} : { GIT_SSH_COMMAND: `${quoted(program)} -i ${quoted(key)}` } } };
}

/** Git has not come in there: whatever the program that logs in has said, these are the last words of git, and nothing was sent by then. */
const NOT_IN = /could not read from remote repository/iu;
/** These are of the network, and nobody gets further with another key. */
const NO_NETWORK = /^ssh: (?:could not resolve hostname|connect to host) /imu;
const WITHOUT_A_PASSWORD = /terminal prompts disabled|could not read (?:username|password)|authentication failed/iu;

/** Nobody was let in. In a console git can ask for a password, for a key or whether a new server is the right one. */
const notIn = (words: string, { what, server, branch }: Goal): NotNow => ({ refused: NOT_IN.test(words) || WITHOUT_A_PASSWORD.test(words) ? `${words}\nIn a terminal git can ask you for what is missing: git ${what} ${server} ${branch}` : words });

interface Come {
  readonly answer: NotNow | string;
  readonly way: Way;
}

/** Goes to a server the way git would, and when nobody lets it in there, the way TortoiseGit would. */
export async function throughEach(world: World, goal: Goal, go: (way: Way) => Promise<NotNow | string>): Promise<Come> {
  const first = await own(world, goal.root);
  const answer = await go(first);
  if (typeof answer === 'string') return { answer, way: first };
  const isLoginRefused = NOT_IN.test(answer.refused) && !NO_NETWORK.test(answer.refused);
  const second = isLoginRefused ? await ofTortoiseGit(world, goal) : null;
  if (second === null) return { answer: notIn(answer.refused, goal), way: first };
  const again = await go(second);
  return { answer: typeof again === 'string' ? again : notIn(`${first.whose}: ${answer.refused}\n${second.whose}: ${again.refused}`, goal), way: second };
}
