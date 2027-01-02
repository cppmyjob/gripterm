import type { FolderChoice } from '@gripterm/protocol';
import type { FullEnv } from '../../programs/environment';
import { folderFor, insteadOfIt } from '../folder-words';
import type { Folders } from '../system';
import { askMac } from './ask-mac';
import { withWindow } from './message';

const CHOOSE = withWindow(`const panel = $.NSOpenPanel.openPanel; panel.canChooseDirectories = true; panel.canChooseFiles = false; panel.canCreateDirectories = true; panel.message = given('GRIPTERM_TITLE');
panel.directoryURL = $.NSURL.fileURLWithPath(given('GRIPTERM_NEAR')); comes(); return Number(panel.runModal) === 1 ? panel.URL.path.js : '';`);

export class FolderWindow implements Folders {
  private readonly _env: FullEnv;
  private _open = new AbortController();

  constructor(env: FullEnv) {
    this._env = env;
  }

  /** Opens at this folder, when it is there. */
  public async ask(near: string, isForAFile = false): Promise<FolderChoice> {
    this.close();
    const open = new AbortController();
    this._open = open;
    const folder = await askMac({ words: CHOOSE, given: { GRIPTERM_NEAR: near, GRIPTERM_TITLE: folderFor(isForAFile) }, env: this._env, taken: open.signal });
    if (folder === null && !open.signal.aborted) return { folder: null, refused: `macOS did not open its window for folders. ${insteadOfIt(isForAFile)}` };
    return { folder: folder === '' ? null : folder, refused: null };
  }

  public close(): void {
    this._open.abort();
  }
}
