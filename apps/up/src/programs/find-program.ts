import { constants } from 'node:fs';
import { access, readFile, stat } from 'node:fs/promises';
import path from 'node:path';

/** A program, and what has to be said before its own arguments. */
export interface Found {
  readonly file: string;
  readonly before: readonly string[];
}

export interface Where {
  readonly path: string | undefined;
  readonly pathExt: string | undefined;
  readonly windows: boolean;
}

const USUAL_ENDINGS = '.COM;.EXE;.BAT;.CMD';
/** npm puts a small command file beside its packages. This is the line that says what it runs. */
const WHAT_NPM_RUNS = /"%(?:~dp0|dp0%)\\([^"%]+\.(?:c?js|mjs|exe))"\s+%\*/iu;

async function canRun(file: string): Promise<boolean> {
  try {
    await access(file, constants.X_OK);
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

/** A command file needs a shell, and a shell reads our arguments in its own way. So we go straight to what it runs. */
async function behindCommandFile(file: string): Promise<Found | null> {
  const target = WHAT_NPM_RUNS.exec(await readFile(file, 'utf8'))?.[1];
  if (target === undefined) return null;
  const program = path.join(path.dirname(file), ...target.split('\\'));
  if (!await canRun(program)) return null;
  return program.toLowerCase().endsWith('.exe') ? { file: program, before: [] } : { file: process.execPath, before: [program] };
}

/** Looks for a program the way a shell would. Null is an ordinary answer: the person may not have it. */
export async function findProgram(name: string, where: Where): Promise<Found | null> {
  // On Windows the ending is what makes a file a program.
  const endings = where.windows ? (where.pathExt ?? USUAL_ENDINGS).split(';').filter((ending) => ending !== '') : [''];
  const folders = (where.path ?? '').split(path.delimiter).filter((folder) => path.isAbsolute(folder));
  for (const file of folders.flatMap((folder) => endings.map((ending) => path.join(folder, `${name}${ending.toLowerCase()}`)))) {
    if (!await canRun(file)) continue;
    const found = /\.(?:cmd|bat)$/iu.test(file) ? await behindCommandFile(file) : { file, before: [] };
    if (found !== null) return found;
  }
  return null;
}
