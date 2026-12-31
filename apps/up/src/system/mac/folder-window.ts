import type { FolderChoice } from '@gripterm/protocol';
import type { FullEnv } from '../../programs/environment';
import type { Folders } from '../system';
import { askMac } from './ask-mac';
import { withWindow } from './message';

const CHOOSE = withWindow(`const panel = $.NSOpenPanel.openPanel; panel.canChooseDirectories = true; panel.canChooseFiles = false; panel.canCreateDirectories = true; panel.message = 'Folder for the new terminal';
panel.directoryURL = $.NSURL.fileURLWithPath(given('GRIPTERM_NEAR')); comes(); return Number(panel.runModal) === 1 ? panel.URL.path.js : '';`);
const NOT_OPENED: FolderChoice = { folder: null, refused: 'macOS did not open its window for folders. Write the folder here instead.' };

export class FolderWindow implements Folders {
  private readonly _env: FullEnv;
  private _open = new AbortController();

  constructor(env: FullEnv) {
    this._env = env;
  }

  /** Opens at this folder, when it is there. */
  public async ask(near: string): Promise<FolderChoice> {
    this.close();
    const open = new AbortController();
    this._open = open;
    const folder = await askMac({ words: CHOOSE, given: { GRIPTERM_NEAR: near }, env: this._env, taken: open.signal });
    if (folder === null && !open.signal.aborted) return NOT_OPENED;
    return { folder: folder === '' ? null : folder, refused: null };
  }

  public close(): void {
    this._open.abort();
  }
}
