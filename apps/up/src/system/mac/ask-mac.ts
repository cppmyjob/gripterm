import { ask } from '../../programs/ask';
import type { FullEnv } from '../../programs/environment';

const SCRIPTS = '/usr/bin/osascript';
/** Somebody may be reading or choosing. */
const AS_LONG_AS_IT_TAKES = 0;
/** What was given for the question, by its name. */
const GIVEN = "ObjC.import('Foundation'); const given = (name) => $.NSProcessInfo.processInfo.environment.objectForKey(name);";

interface Question {
  /** In the JavaScript every Mac has. They answer with a text. */
  readonly words: string;
  /** What comes from a person or from the disk. It goes in by the environment, where nobody takes it for a command. */
  readonly given: FullEnv;
  readonly env: FullEnv;
  /** Nobody wants to know any more. */
  readonly taken?: AbortSignal;
}

/** Asks the Mac for something Node cannot do by itself. Brings back the answer, empty when there is none, and null when it did not work. */
export async function askMac({ words, given, env, taken }: Question): Promise<string | null> {
  const said = await ask({ file: SCRIPTS, args: ['-l', 'JavaScript', '-e', `${GIVEN}\nfunction run() { ${words} }`], folder: '/', env: { ...env, ...given } }, AS_LONG_AS_IT_TAKES, taken);
  return said === null ? null : said.replace(/\n$/u, '');
}
