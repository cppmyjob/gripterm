import type { FolderChoice } from '@gripterm/protocol';
import type { FullEnv } from '../../programs/environment';
import { folderFor, insteadOfIt } from '../folder-words';
import type { Folders } from '../system';
import { CHOOSE } from './choose-folder';
import { askWindows } from './ask-windows';

export class FolderWindow implements Folders {
  private readonly _env: FullEnv;
  private readonly _icon: string;
  private _open = new AbortController();

  constructor(env: FullEnv, icon: string) {
    this._env = env;
    this._icon = icon;
  }

  /** Opens at this folder, when it is there. */
  public async ask(near: string, isForAFile = false): Promise<FolderChoice> {
    this.close();
    const open = new AbortController();
    this._open = open;
    const folder = await askWindows({ words: CHOOSE, given: { GRIPTERM_NEAR: near, GRIPTERM_ICON: this._icon, GRIPTERM_TITLE: folderFor(isForAFile) }, env: this._env, taken: open.signal });
    if (folder === null && !open.signal.aborted) return { folder: null, refused: `Windows did not open its window for folders. ${insteadOfIt(isForAFile)}` };
    return { folder: folder === '' ? null : folder, refused: null };
  }

  public close(): void {
    this._open.abort();
  }
}
