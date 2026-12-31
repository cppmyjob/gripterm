import type { FolderChoice } from '@gripterm/protocol';
import type { FullEnv } from '../../programs/environment';
import { CHOOSE } from './choose-folder';
import { askWindows } from './ask-windows';

const NOT_OPENED: FolderChoice = { folder: null, refused: 'Windows did not open its window for folders. Write the folder here instead.' };

/** Where a person chooses a folder, on this computer. One at a time: whoever asks again wants the new one. */
export class FolderWindow {
  private readonly _env: FullEnv;
  private readonly _icon: string;
  private _open = new AbortController();

  constructor(env: FullEnv, icon: string) {
    this._env = env;
    this._icon = icon;
  }

  /** Opens at this folder, when it is there. */
  public async ask(near: string): Promise<FolderChoice> {
    this.close();
    const open = new AbortController();
    this._open = open;
    const folder = await askWindows({ words: CHOOSE, given: { GRIPTERM_NEAR: near, GRIPTERM_ICON: this._icon }, env: this._env, taken: open.signal });
    if (folder === null && !open.signal.aborted) return NOT_OPENED;
    return { folder: folder === '' ? null : folder, refused: null };
  }

  public close(): void {
    this._open.abort();
  }
}
