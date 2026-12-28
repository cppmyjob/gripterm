import { stat } from 'node:fs/promises';
import path from 'node:path';
import { samePath } from '@gripterm/core';

/** A folder whose versions are kept, and by what. */
export interface Kept {
  readonly path: string;
  readonly keeper: 'git' | 'svn';
}

const isThere = async (file: string): Promise<boolean> => await stat(file).then(() => true, () => false);

/** Finds what keeps the versions of files. It remembers what it has seen, so one of these serves one question. */
export class Keepers {
  private readonly _home: string;
  private readonly _known = new Map<string, Promise<Kept | null>>();

  /** Some keep the settings in their home folder with git, and everything they have lies in there. That does not make a project of it, unless somebody looks at the home itself. */
  constructor(home: string) {
    this._home = home;
  }

  /** The nearest one, from this folder up. */
  public async above(folder: string): Promise<Kept | null> {
    const found = await this._from(folder);
    return found !== null && samePath(found.path, this._home) && !samePath(folder, this._home) ? null : found;
  }

  private async _from(folder: string): Promise<Kept | null> {
    const known = this._known.get(folder) ?? this._look(folder);
    this._known.set(folder, known);
    return await known;
  }

  private async _look(folder: string): Promise<Kept | null> {
    if (await isThere(path.join(folder, '.git'))) return { path: folder, keeper: 'git' };
    if (await isThere(path.join(folder, '.svn'))) return { path: folder, keeper: 'svn' };
    const parent = path.dirname(folder);
    return parent === folder ? null : await this._from(parent);
  }
}
