import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { NotNow } from '@gripterm/core';
import type { FullEnv } from '../../programs/environment';
import type { Elsewhere as Contract } from '../system';

/** Editors that go to a line, by the command a person would type and by the program that is behind it. */
const EDITORS = [['code.cmd', 'Code.exe'], ['cursor.cmd', 'Cursor.exe'], ['windsurf.cmd', 'Windsurf.exe'], ['codium.cmd', 'VSCodium.exe']] as const;
/** The command lies deeper than the program, and each editor has its own idea of how deep. */
const MOST_ABOVE = 4;
/** No spaces and no quotes: nobody writes an address like that, and a program could take it for two words. */
const WEB_PAGE = /^https?:\/\/[^\s"'<>\\^`{|}]+$/iu;
/** What an editor leaves in its own terminals. Another one that finds it would not open a window. */
const OF_AN_EDITOR = /^(?:ELECTRON_|VSCODE_)/u;

/** Null when it has started, or why it has not. `asWritten` leaves the quotes to us. */
type Start = (file: string, args: readonly string[], asWritten: boolean) => Promise<string | null>;

/** Starts a program that has a window of its own and lives on without us. */
export const starter = (env: FullEnv): Start => async (file, args, asWritten) => await new Promise((resolve) => {
  const own = Object.fromEntries(Object.entries(env).filter(([name]) => !OF_AN_EDITOR.test(name)));
  // Then nobody else puts its own name into quotes either, and it would end at the first space.
  const program = spawn(file, [...args], { ...asWritten ? { argv0: `"${file}"` } : {}, env: own, detached: true, stdio: 'ignore', windowsVerbatimArguments: asWritten });
  program.once('error', (error) => { resolve(error.message); });
  program.once('spawn', () => { program.unref(); resolve(null); });
});

const isFile = async (file: string): Promise<boolean> => await stat(file).then((found) => found.isFile(), () => false);

async function above(folder: string, program: string, left = MOST_ABOVE): Promise<string | null> {
  if (await isFile(path.join(folder, program))) return path.join(folder, program);
  return left === 1 ? null : await above(path.dirname(folder), program, left - 1);
}

/** Opens what belongs to another program: a file in the editor of the person or in its folder, a page of the web in their browser. The file itself is never started. */
export class Elsewhere implements Contract {
  private readonly _env: FullEnv;
  private readonly _start: Start;

  constructor(env: FullEnv, start = starter(env)) {
    this._env = env;
    this._start = start;
  }

  public async open({ what, path: file, line }: Parameters<Contract['open']>[0]): Promise<NotNow | object> {
    switch (what) {
      case 'browser': return WEB_PAGE.test(file) ? await this._begin(this._windows('System32/rundll32.exe'), ['url.dll,FileProtocolHandler', file]) : { refused: 'This is no address of a web page.' };
      case 'folder': return await this._begin(this._windows('explorer.exe'), [`/select,"${path.normalize(file)}"`], true);
      case 'editor': {
        const editor = await this._editor();
        if (editor === null) return await this._begin(this._windows('System32/notepad.exe'), [file]);
        return await this._begin(editor, line === null ? [file] : ['--goto', `${file}:${line}`]);
      }
    }
  }

  private _windows(program: string): string {
    return path.join(this._valueOf('SYSTEMROOT') ?? 'C:\\Windows', program);
  }

  private _valueOf(name: string): string | undefined {
    return Object.entries(this._env).find(([other]) => other.toUpperCase() === name)?.[1];
  }

  private async _begin(file: string, args: readonly string[], asWritten = false): Promise<NotNow | object> {
    const why = await this._start(file, args, asWritten);
    return why === null ? {} : { refused: why };
  }

  /** The first one a person would get by typing its name. */
  private async _editor(): Promise<string | null> {
    const folders = (this._valueOf('PATH') ?? '').split(path.delimiter).filter((folder) => path.isAbsolute(folder));
    for (const [folder, command, program] of folders.flatMap((one) => EDITORS.map((editor) => [one, ...editor] as const))) {
      const found = await isFile(path.join(folder, command)) ? await above(folder, program) : null;
      if (found !== null) return found;
    }
    return null;
  }
}
