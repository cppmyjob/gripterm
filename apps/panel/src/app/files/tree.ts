import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { lastPart, samePath, wayTo } from '@gripterm/core';
import type { Entry, Listed, Mark } from '@gripterm/protocol';
import { Questions } from '../connection/questions';
import { keyOf, marksOf } from './marked';
import { Remarks } from './remarks/remarks';
import { Sheets } from './sheets';
import { FolderWork } from './work';

/** A line of the tree. */
export interface Branch {
  readonly path: string;
  readonly name: string;
  readonly depth: number;
  readonly isFolder: boolean;
  /** It is one of the folders the agent works in, and stays as it is. */
  readonly isRoot: boolean;
  readonly isOpen: boolean;
  readonly isIgnored: boolean;
  /** Of a folder: the most important one of those in it. */
  readonly mark: Mark | null;
  /** Instead of a file: what is not shown, or why nothing is. */
  readonly words: string | null;
  /** Its name is being written. */
  readonly isWritten: boolean;
}

/** A name somebody writes: of something new in a folder, or another one for what is there. */
interface Writing {
  readonly what: 'file' | 'folder' | 'name';
  /** The folder it is made in, or what gets the name. */
  readonly path: string;
  readonly refused: string | null;
  /** It is written, and Windows may take a second and more to give another name. Left out until then. */
  readonly isAsked?: boolean;
}

const slashOf = (path: string): string => (path.includes('/') && !path.includes('\\') ? '/' : '\\');
const inside = (folder: string, name: string): string => `${folder.replace(/[\\/]$/u, '')}${slashOf(folder)}${name}`;
export const folderOf = (path: string): string => path.replace(/[\\/][^\\/]*$/u, '');

/** All files of the folders of a terminal. What lies in a folder is read when somebody opens it, and again when there is a reason to ask git. */
@Injectable()
export class Tree {
  /** While the mouse is over it no line moves by itself. */
  public readonly pointed = signal(false);
  public readonly writing = signal<Writing | null>(null);
  public readonly branches = computed<readonly Branch[]>(() => this._roots().flatMap((path) => this._branch(path, { name: lastPart(path), isFolder: true, isIgnored: false, isRepository: false }, 0)));
  /** What has come and gone since the mouse is over it. */
  public readonly fresh = computed(() => {
    const names = (listed: Listed | undefined): ReadonlySet<string> => new Set(listed?.entries.map(({ name }) => name));
    const all = [...this._later()].map(([path, listed]) => ({ now: names(listed), before: names(this._listed().get(path)) }));
    const missing = (from: ReadonlySet<string>, other: ReadonlySet<string>): number => [...from].filter((name) => !other.has(name)).length;
    return { come: all.reduce((sum, { now, before }) => sum + missing(now, before), 0), gone: all.reduce((sum, { now, before }) => sum + missing(before, now), 0) };
  });

  private readonly _questions = inject(Questions);
  private readonly _work = inject(FolderWork);
  private readonly _sheets = inject(Sheets);
  private readonly _remarks = inject(Remarks);
  private readonly _open = signal<ReadonlySet<string>>(new Set());
  private readonly _listed = signal<ReadonlyMap<string, Listed>>(new Map());
  /** Read again while the mouse was over the tree. */
  private readonly _later = signal<ReadonlyMap<string, Listed>>(new Map());
  private readonly _roots = computed(() => this._work.places().map(({ path }) => path));
  private readonly _marks = computed(() => marksOf(this._work.folders()));
  /** Repositories in the open folders that are open themselves. */
  private readonly _repositories = computed(() => {
    const roots = this._roots();
    return [...this._listed().values()].flatMap(({ path, entries }) => entries.filter(({ isRepository }) => isRepository).map(({ name }) => inside(path, name)))
      .filter((path) => this._open().has(keyOf(path)) && !roots.some((root) => samePath(root, path)) && roots.some((root) => wayTo(root, path) !== null));
  }, { equal: (one, other) => one.join('\n') === other.join('\n') });
  /** Projects whose folder was opened once by itself. Whoever closes it wants it closed. */
  private readonly _met = new Set<string>();
  private _reading = false;
  private _again = false;

  constructor() {
    effect(() => {
      const [first] = this._roots();
      if (first === undefined || this._met.has(keyOf(first))) return;
      this._met.add(keyOf(first));
      this._open.update((before) => new Set([...before, keyOf(first)]));
      untracked(() => { void this._read([first]); });
    });
    // Repositories somebody looks into, and that nobody else asks about.
    effect(() => { this._work.opened.set(this._repositories()); });
    effect(() => { if (!this.pointed()) untracked(() => { this.show(); }); });
  }

  /** Opens a folder, or closes it. */
  public turn(path: string): void {
    const key = keyOf(path);
    const isOpen = this._open().has(key);
    this._open.update((before) => new Set(isOpen ? [...before].filter((other) => other !== key) : [...before, key]));
    if (!isOpen) void this.look(path);
  }

  /** The person has done something there and wants to see it now. */
  public async look(path: string): Promise<void> {
    await this._read([path]);
    this._work.touch(path);
  }

  /** Reads every open folder anew. One time after the other, and once more for whatever happens meanwhile. */
  public async refresh(): Promise<void> {
    const paths = untracked(this.branches).filter(({ isOpen }) => isOpen).map(({ path }) => path);
    this._again = this._reading;
    if (this._reading || paths.length === 0) return;
    this._reading = true;
    const { told } = await this._questions.ask({ kind: 'folders', paths });
    this._later.update((before) => new Map([...before, ...(told?.folders ?? []).map((listed) => [keyOf(listed.path), listed] as const)]));
    if (!untracked(this.pointed)) this.show();
    this._reading = false;
    if (this._again) await this.refresh();
  }

  /** What was read meanwhile is seen from now on. */
  public show(): void {
    if (this._later().size === 0) return;
    this._listed.update((before) => new Map([...before, ...this._later()]));
    this._later.set(new Map());
  }

  /** The person begins to write a name. A folder has to be open for something new in it. */
  public write(what: Writing['what'], path: string): void {
    this.writing.set({ what, path, refused: null });
    if (what !== 'name' && !this._open().has(keyOf(path))) this.turn(path);
  }

  /** The name is written, or the person has thought better of it. */
  public async name(name: string | null): Promise<void> {
    const writing = this.writing();
    const isLeft = name === null || (writing?.what === 'name' && name.trim() === lastPart(writing.path));
    if (writing === null || isLeft) { this.writing.set(null); return; }
    if (writing.isAsked === true) return;
    await this._name(writing, name);
  }

  /** Moves it to the Recycle Bin, or tells why not. */
  public async recycle(path: string): Promise<string | null> {
    const { refused } = await this._questions.ask({ kind: 'recycle', path });
    await this.look(folderOf(path));
    return refused;
  }

  private async _name({ what, path }: Writing, name: string): Promise<void> {
    this.writing.set({ what, path, refused: null, isAsked: true });
    const { told, refused } = await this._questions.ask(what === 'name' ? { kind: 'rename', path, name } : { kind: 'make', folder: path, name, what });
    this.writing.set(told === null ? { what, path, refused } : null);
    if (told !== null) await this._show(what, path, told.path);
  }

  /** What came of a name: a new file is there to be written in, and what was open under the old one goes along. */
  private async _show(what: Writing['what'], path: string, now: string): Promise<void> {
    if (what === 'name') for (const one of [this._sheets, this._remarks]) one.move(path, now);
    if (what === 'file') this._sheets.open(now);
    await this.look(what === 'name' ? folderOf(path) : path);
  }

  private async _read(paths: readonly string[]): Promise<void> {
    const { told } = await this._questions.ask({ kind: 'folders', paths });
    this._listed.update((before) => new Map([...before, ...(told?.folders ?? []).map((listed) => [keyOf(listed.path), listed] as const)]));
  }

  private _branch(path: string, { name, isFolder, isIgnored }: Entry, depth: number): readonly Branch[] {
    const writing = this.writing();
    const isMine = writing !== null && samePath(writing.path, path);
    const isOpen = isFolder && this._open().has(keyOf(path));
    const own: Branch = { path, name, depth, isFolder, isRoot: depth === 0, isOpen, isIgnored, mark: this._marks().get(keyOf(path)) ?? null, words: null, isWritten: isMine && writing.what === 'name' };
    const line = (over: Partial<Branch>): Branch => ({ ...own, name: '', depth: depth + 1, isFolder: false, isRoot: false, isOpen: false, mark: null, isWritten: false, ...over });
    const fresh = isMine && writing.what !== 'name' ? [line({ path: inside(path, '\n'), isWritten: true })] : [];
    return [own, ...fresh, ...(isOpen ? this._inside(path, isIgnored, line) : [])];
  }

  /** What lies in an open folder, and what is to be said about it. Nothing until it has been read. */
  private _inside(folder: string, isIgnored: boolean, line: (over: Partial<Branch>) => Branch): readonly Branch[] {
    const listed = this._listed().get(keyOf(folder));
    if (listed === undefined) return [];
    const { entries, inAll, trouble } = listed;
    const { depth } = line({});
    const more = inAll > entries.length ? `and ${inAll - entries.length} more: look for them by name` : null;
    const words = trouble ?? (inAll === 0 ? 'empty' : more);
    return [
      ...entries.flatMap((entry) => this._branch(inside(folder, entry.name), { ...entry, isIgnored: isIgnored || entry.isIgnored }, depth)),
      ...(words === null ? [] : [line({ path: inside(folder, '\n\n'), words })]),
    ];
  }
}
