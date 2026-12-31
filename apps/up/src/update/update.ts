import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { onlyOne } from '../storage/only-one';
import { here } from '../system/here';
import type { Npm } from './npm';

const NAME = 'gripterm';
/** Nothing else gets into a line of the console. */
const IS_VERSION = /^\d+\.\d+\.\d+$/u;
const FAILED = 1;
const WRONG_USE = 2;

interface UpdateOptions {
  /** The version the person has named; null for the newest. */
  readonly wanted: string | null;
  /** This one. */
  readonly version: string;
  /** Where this program lies. */
  readonly folder: string;
  readonly data: string;
  readonly npm: Pick<Npm, 'forget' | 'run'>;
  readonly say: (line: string) => void;
  /** npm begins to replace the files. Whoever stops the program now has neither the old version nor the new one. */
  readonly halfway: () => void;
}

/** What came of it, in words for the person at the console. */
interface Outcome {
  readonly ok: boolean;
  readonly words: string;
}
const no = (words: string): Outcome => ({ ok: false, words });
const yes = (words: string): Outcome => ({ ok: true, words });

const isNewer = (one: string, other: string): boolean => one.localeCompare(other, 'en', { numeric: true }) > 0;

/** The version that lies there now; null when nothing whole does. */
function versionIn(folder: string): string | null {
  try {
    return (JSON.parse(readFileSync(path.join(folder, 'package.json'), 'utf8')) as { readonly version: string }).version;
  } catch {
    return null;
  }
}

/** One name for a folder, whichever way somebody came to it; null when there is none. */
function realName(folder: string): string | null {
  try {
    return realpathSync.native(folder);
  } catch {
    return null;
  }
}

/** Where Node belongs to everybody, only the administrator may change what is installed. npm says that in a word nobody understands. */
function withMoreRights(next: string, said: string): string {
  const { asAdministrator, npm } = here.says;
  return asAdministrator !== null && said.includes('EACCES') ? ` Its folder belongs to the administrator, so this does it:\n\n    ${asAdministrator} ${npm} install -g ${NAME}@${next}\n` : '';
}

/** Installs it, and believes the disk and not npm. */
async function install(next: string, { version, folder, npm, say, halfway }: UpdateOptions): Promise<Outcome> {
  say(`Installing ${next}. This takes a few seconds.`);
  halfway();
  const { ok, said } = await npm.run('install', '--global', `${NAME}@${next}`);
  // It puts the old one back when something goes wrong, and now and then it fails at that too.
  if (versionIn(folder) === null) await npm.run('install', '--global', `${NAME}@${version}`);
  const now = versionIn(folder);
  if (ok && now === next) return yes(`${next === version ? `Gripterm ${next} was installed again.` : `Gripterm was ${version} and is ${next} now.`} Start it with: gripterm up`);
  if (now === null) return no(`npm could not install ${next}, and Gripterm ${version} is gone. This brings it back:\n\n    ${here.says.npm} install -g ${NAME}@${version}\n\n${said}`);
  return no(`npm could not install ${next}. Gripterm ${now} is still here.${withMoreRights(next, said)}\n${said}`);
}

async function replace(options: UpdateOptions): Promise<Outcome> {
  const { wanted, version, folder, npm, say } = options;
  if (here.runsTerminals(folder)) return no('A terminal of this Gripterm runs in another window, with another data folder. Close that window first, then update.');
  const root = await npm.run('root', '--global');
  if (!root.ok) return no(`npm does not answer. Nothing was changed.\n${root.said}`);
  // It would update the copy it has installed, and this one would stay as it is.
  if (realName(folder) !== realName(path.join(root.out.trim(), NAME))) return no(`npm did not install this copy of Gripterm and cannot update it: ${folder}`);
  if (wanted !== null) return await install(wanted, options);

  say('Asking npm which version is the newest.');
  const { ok, out, said } = await npm.run('view', NAME, 'version');
  const newest = out.trim();
  if (!ok || !IS_VERSION.test(newest)) return no(`npm does not say which version is the newest. Nothing was changed.\n${said}`);
  return isNewer(newest, version) ? await install(newest, options) : yes(`There is nothing newer. This is ${version}, and npm has ${newest}.`);
}

/** Puts another version of the program in the place of this one. Answers with the code for the system. */
export async function update(options: UpdateOptions): Promise<number> {
  const { wanted, data, npm, say } = options;
  if (wanted !== null && !IS_VERSION.test(wanted)) {
    say(`"${wanted}" is not the number of a version. One is written like this: gripterm update 0.1.0`);
    return WRONG_USE;
  }
  // The files would be taken away from under a program that runs.
  const one = await onlyOne(data, () => { say('The window cannot be opened now. Try again when this is done.'); });
  if (one === null) {
    say('Gripterm is open. Close its window first, then update it.');
    return FAILED;
  }
  const { ok, words } = await replace(options);
  await one.leave();
  say(words);
  if (ok) npm.forget();
  return ok ? 0 : FAILED;
}
