import { spawn } from 'node:child_process';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import type { NotNow } from '@gripterm/core';
import type { FullEnv } from '../../programs/environment';
import type { Elsewhere as Contract } from '../system';
import { askMac } from './ask-mac';

/** Editors that go to a line, by the command a person would type, and where it lies inside of the program: not everybody has put it into their path. */
const EDITORS = [['code', 'Visual Studio Code'], ['cursor', 'Cursor'], ['windsurf', 'Windsurf'], ['codium', 'VSCodium']] as const;
const INSIDE = 'Contents/Resources/app/bin';
const OPEN = '/usr/bin/open';
/** No spaces and no quotes: nobody writes an address like that, and a program could take it for two words. */
const WEB_PAGE = /^https?:\/\/[^\s"'<>\\^`{|}]+$/iu;
/** Which browser the person has chosen for pages of the web: the folder of that program. */
const CHOSEN = "ObjC.import('AppKit'); return $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.URLWithString('https://example.com')).path.js;";
/** Our window is one of these as well, and the Mac would give a page to either. One that is started anew gives it to the one of the person, or is that one from then on. */
const AS_OUR_WINDOW = /\/(?:Google Chrome|Microsoft Edge)\.app$/u;
/** What an editor leaves in its own terminals. Another one that finds it would not open a window. */
const OF_AN_EDITOR = /^(?:ELECTRON_|VSCODE_)/u;

/** Null when it has done it, or why it has not. */
type Start = (file: string, args: readonly string[]) => Promise<string | null>;

/** These hand their work over to a program with a window, and are gone in a moment. */
export const starter = (env: FullEnv): Start => async (file, args) => await new Promise((resolve) => {
  const own = Object.fromEntries(Object.entries(env).filter(([name]) => !OF_AN_EDITOR.test(name)));
  const program = spawn(file, [...args], { env: own, detached: true, stdio: ['ignore', 'ignore', 'pipe'] });
  let complaint = '';
  program.stderr.on('data', (piece: Buffer) => { complaint += piece.toString(); });
  program.once('error', (error) => { resolve(error.message); });
  program.once('close', (code) => { resolve(code === 0 ? null : complaint.trim() || 'macOS did not open it.'); });
});

const isFile = async (file: string): Promise<boolean> => await stat(file).then((found) => found.isFile(), () => false);

/** Opens what belongs to another program: a file in the editor of the person or in its folder, a page of the web in their browser. The file itself is never started. */
export class Elsewhere implements Contract {
  private readonly _env: FullEnv;
  private readonly _start: Start;
  private readonly _chosen: () => Promise<string | null>;

  constructor(env: FullEnv, start = starter(env), chosen = async (): Promise<string | null> => await askMac({ words: CHOSEN, given: {}, env })) {
    this._env = env;
    this._start = start;
    this._chosen = chosen;
  }

  public async open({ what, path: file, line }: Parameters<Contract['open']>[0]): Promise<NotNow | object> {
    switch (what) {
      case 'browser': {
        if (!WEB_PAGE.test(file)) return { refused: 'This is no address of a web page.' };
        const browser = await this._chosen() ?? '';
        return await this._begin(OPEN, AS_OUR_WINDOW.test(browser) ? ['-n', '-a', browser, '--args', file] : [file]);
      }
      // With this it shows the file in its folder and does not open it.
      case 'folder': return await this._begin(OPEN, ['-R', file]);
      case 'editor': {
        const editor = await this._editor();
        // With this it is the program for texts, whatever the file is.
        if (editor === null) return await this._begin(OPEN, ['-t', file]);
        return await this._begin(editor, line === null ? [file] : ['--goto', `${file}:${line}`]);
      }
    }
  }

  private async _begin(file: string, args: readonly string[]): Promise<NotNow | object> {
    const why = await this._start(file, args);
    return why === null ? {} : { refused: why };
  }

  /** The first one a person would get by typing its name, and then the first that is there at all. */
  private async _editor(): Promise<string | null> {
    const { PATH: folders = '', HOME: home = '/' } = this._env;
    const typed = folders.split(':').filter((folder) => path.posix.isAbsolute(folder)).flatMap((folder) => EDITORS.map(([command]) => path.posix.join(folder, command)));
    const installed = ['/Applications', path.posix.join(home, 'Applications')].flatMap((folder) => EDITORS.map(([command, name]) => path.posix.join(folder, `${name}.app`, INSIDE, command)));
    for (const file of [...typed, ...installed]) if (await isFile(file)) return file;
    return null;
  }
}
