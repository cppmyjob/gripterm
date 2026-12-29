import { Injectable, inject, signal } from '@angular/core';
import type { Commit, CommittedFile, Told } from '@gripterm/protocol';
import { Questions } from '../connection/questions';
import type { Sheet } from '../files/sheet';
import { Sheets } from '../files/sheets';

/** So much of the number of a commit is enough for a person. */
const SHORT = 7;

/** What is in a commit; the words of git when it does not say it, and null until it has answered. */
export type Content = Told<'commit'> | string | null;

const keyOf = (folder: string, { id }: Pick<Commit, 'id'>): string => `${folder}\n${id}`;

/** The commits somebody has opened. What is in a commit never changes, and it is there again when the person comes back to the list. */
@Injectable()
export class OpenCommits {
  /** The files of the person's last commits are shown among the recent ones. */
  public readonly lastOnes = signal(false);

  private readonly _questions = inject(Questions);
  private readonly _sheets = inject(Sheets);
  private readonly _open = signal<ReadonlyMap<string, Content>>(new Map());

  /** Undefined when nobody has opened it. */
  public of(folder: string, commit: Commit): Content | undefined {
    return this._open().get(keyOf(folder, commit));
  }

  /** Opens it, or closes it. */
  public async turn(folder: string, commit: Commit): Promise<void> {
    const key = keyOf(folder, commit);
    if (this._open().has(key)) { this._open.update((before) => new Map([...before].filter(([other]) => other !== key))); return; }
    this._open.update((before) => new Map(before).set(key, null));
    const { told, refused } = await this._questions.ask({ kind: 'commit', folder, id: commit.id });
    this._open.update((before) => (before.has(key) ? new Map(before).set(key, told ?? refused) : before));
  }

  /** What this commit has changed in a file. */
  public show(folder: string, { id, title }: Commit, { path, was }: CommittedFile): void {
    void this._sheets.openPast(path, `${id.slice(0, SHORT)} ${title}`, async (): Promise<Partial<Sheet>> => {
      const { told, refused } = await this._questions.ask({ kind: 'change', folder, id, path, was });
      return told ?? { trouble: refused };
    });
  }

  /** What was in a file that was deleted since the last commit. */
  public showGone(path: string): void {
    void this._sheets.openPast(path, 'deleted since the last commit', async (): Promise<Partial<Sheet>> => {
      const { told, refused } = await this._questions.ask({ kind: 'before', path, letters: null });
      const text = told?.text ?? null;
      if (text === null) return { trouble: refused ?? 'It was no text, so it cannot be shown here.' };
      return { file: { path, text, stamp: '', letters: { name: 'utf-8', marked: false }, guessed: false, locked: 'This file was deleted. This is how the last commit has it.' }, before: null };
    });
  }

  /** It is what the person looks at. */
  public isInFront({ id }: Commit, { path }: CommittedFile): boolean {
    return this._sheets.front()?.path === path && this._sheets.past()?.words.startsWith(id.slice(0, SHORT)) === true;
  }
}
