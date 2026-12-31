import path from 'node:path';
import { ask } from '../../programs/ask';
import type { FullEnv } from '../../programs/environment';

const SHELL = 'System32/WindowsPowerShell/v1.0';
/** Somebody may be reading or choosing. */
const AS_LONG_AS_IT_TAKES = 0;
/** What the shell prints is in the letters of the console, and this is in letters every console has. */
const TELL = 'if ($answer) { [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($answer)) }';

interface Question {
  /** For the shell every Windows has. They leave their answer in `$answer`. */
  readonly words: string;
  /** What comes from a person or from the disk. It goes in by the environment, where nobody takes it for a command. */
  readonly given: FullEnv;
  readonly env: FullEnv;
  /** Nobody wants to know any more. */
  readonly taken?: AbortSignal;
}

/** Asks Windows for something Node cannot do by itself. Brings back the answer, empty when there is none, and null when it did not work. */
export async function askWindows({ words, given, env, taken }: Question): Promise<string | null> {
  const folder = path.join(process.env.SystemRoot ?? 'C:\\Windows', SHELL);
  const args = ['-NoProfile', '-NonInteractive', '-Command', `$ErrorActionPreference = 'Stop'\n${words}\n${TELL}`];
  const said = await ask({ file: path.join(folder, 'powershell.exe'), args, folder, env: { ...env, ...given } }, AS_LONG_AS_IT_TAKES, taken);
  return said === null ? null : Buffer.from(said, 'base64').toString();
}
