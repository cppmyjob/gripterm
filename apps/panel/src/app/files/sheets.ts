import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { type LettersName, keyOf, samePath, ticked, wayTo } from '@gripterm/core';
import type { Draft, TextFile } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { Sizes } from '../settings/sizes';
import { Fronts, type Past } from './fronts';
import { type Mode, type Sheet, firstOf, insisted, isSameSheet, lost, met, modesOf, modesOfThePast, newSheet, saved, textOf, undone, written } from './sheet';
import { FolderWork } from './work';

/** An agent writes while a person reads. So often the page looks whether the file in front is still the same. */
const LOOK_EVERY_MS = 2000;
/** What is written goes to the program that often: it outlives the page, which may be loaded again at any moment. */
const KEEP_AFTER_MS = 500;

/** An agent may write into the file again and again while a box is ticked in it. */
const TRIES = 3;

/** The line with these words: where it was, or somewhere else when it is there alone. */
function lineOf(text: string, words: string, line: number): number | null {
  const lines = text.split('\n');
  if (lines[line] === words) return line;
  const place = lines.indexOf(words);
  return place !== -1 && place === lines.lastIndexOf(words) ? place : null;
}

/** What the page has of a file already, for whoever is asked what is in it now. */
function whichIsKnown({ file, theirs, picture, letters, draft }: Sheet): { readonly known: string | null; readonly ofEarlier?: boolean } {
  // When it was gone, it is a new one for the person even if it is the old one again.
  const seen = theirs === null ? file ?? picture : theirs.file;
  // They say its letters of the text they see. Whatever has come since may be written in others, and so may the one below what they have not saved.
  const ofEarlier = letters !== null && (seen !== null || draft !== null);
  return { known: seen?.stamp ?? null, ...(ofEarlier ? { ofEarlier } : {}) };
}

/**
 * The files that are open. Each terminal has one in front.
 *
 * What somebody has written and not saved stays until it is saved or taken back, whatever
 * else is opened meanwhile.
 */
@Injectable()
export class Sheets {
  public readonly front = computed(() => this._fronts.now());
  /** Of the file in front, when it is one that lies on the disk. */
  public readonly path = computed(() => this._fronts.path());
  /** Another one when somebody has opened a file or the same one again, or has gone to another terminal; null when none is in front. */
  public readonly visit = computed(() => this.front()?.visit ?? null);
  /** What is in front is not as it lies on the disk now, but as it was once. */
  public readonly past = computed(() => this.front()?.past ?? null);
  /** Where to go in the file in front. Null when the person is there. */
  public readonly goal = computed(() => this.front()?.goal ?? null);
  /** The file in front takes the whole width, over its terminal. */
  public readonly wide = computed(() => (this.front()?.wide ?? false) && this._sizes.areFilesOpen());
  public readonly sheet = computed(() => this.past()?.sheet ?? this._sheets().get(this.path() ?? '') ?? null);
  public readonly modes = computed(() => {
    const [sheet, ways] = [this.sheet(), this.past() === null ? modesOf : modesOfThePast];
    return sheet === null ? [] : ways(sheet);
  });
  public readonly mode = computed(() => this.modes().find((mode) => mode === this.front()?.mode) ?? firstOf(this.modes(), this.goal()?.line ?? null));
  /** What the person sees has the same lines on the disk. One that is not saved may have others, and so may one as it was once. */
  public readonly isOnTheDisk = computed(() => this.past() === null && this.sheet()?.draft === null);
  /** Paths of those with something that is not saved. */
  public readonly unsaved = computed<readonly string[]>(() => [...this._sheets().values()].filter(({ draft }) => draft !== null).map(({ path }) => path));

  private readonly _desk = inject(Desk);
  private readonly _questions = inject(Questions);
  private readonly _connection = inject(CONNECTION);
  private readonly _sizes = inject(Sizes);
  private readonly _work = inject(FolderWork);
  private readonly _sheets = signal<ReadonlyMap<string, Sheet>>(new Map());
  private readonly _fronts = new Fronts(computed(() => { const terminal = this._desk.chosen(); return terminal === null ? '' : keyOf(terminal.address); }));
  /** Which text the last commit may have: another one after another commit. */
  private readonly _comparison = computed(() => { const path = this.path(); return path === null ? null : `${this._work.folderOf(path)?.head ?? ''} ${path}`; });
  /** The first line in sight, for whoever comes back to a file. */
  private readonly _tops = new Map<string, number>();
  private readonly _looking = new Set<string>();
  /** One file is saved one time after the other: each needs the stamp of the one before. */
  private readonly _saving = new Map<string, Promise<void>>();
  private readonly _keeping = new Map<string, ReturnType<typeof setTimeout>>();

  constructor() {
    const clock = setInterval(() => { this._lookAgain(); }, LOOK_EVERY_MS);
    const leaving = (): void => { for (const path of [...this._keeping.keys()]) this._keep(path); };
    globalThis.addEventListener('pagehide', leaving);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(clock);
      globalThis.removeEventListener('pagehide', leaving);
    });
    effect(() => { if (this._connection.open()) untracked(() => { void this._findDrafts(); }); });
    effect(() => { if (this._desk.chosen() !== null) untracked(() => { this._fronts.leave(''); }); });
    effect(() => {
      if (this._comparison() !== null) untracked(() => { void this._compare(this.path() ?? ''); });
    });
  }

  public open(named: string, line: number | null = null): void {
    // An agent may write the name of a file with other large and small letters, and it is the same file.
    const path = [...this._sheets().keys()].find((known) => samePath(known, named)) ?? named;
    this._bring({ path, past: null, goal: line === null ? null : { line } });
    this._lookAnew(path);
  }

  /** The file that was in front before this one comes again, as the person has left it. */
  public back(): void {
    this._fronts.back();
    const path = this.path();
    if (path !== null) this._lookAnew(path);
  }

  /** Shows a file as it was once. What that was comes a little later. */
  public async openPast(path: string, words: string, ask: () => Promise<Partial<Sheet>>): Promise<void> {
    const past: Past = { words, sheet: newSheet(path) };
    this._bring({ path, past, goal: null });
    this._fronts.fill(past, { ...past.sheet, ...await ask() });
  }

  /** Takes the file away. What is not saved stays, and is there when it is opened again. */
  public shut(): void {
    const path = this.front()?.path ?? '';
    this._fronts.shut();
    if (!this.unsaved().includes(path) && !this._fronts.has(path)) this._sheets.update((before) => new Map([...before].filter(([key]) => key !== path)));
  }

  /** A file has another name now, or a folder it lies in. What was not saved goes with it. */
  public move(from: string, to: string): void {
    const now = (path: string): string => (wayTo(from, path) === null ? path : `${to}${path.slice(from.length)}`);
    const drafts = this.unsaved().filter((path) => now(path) !== path);
    this._sheets.update((before) => new Map([...before].map(([path, sheet]) => [now(path), { ...sheet, path: now(path), file: sheet.file === null ? null : { ...sheet.file, path: now(path) } }])));
    this._fronts.rename(now);
    for (const path of drafts.flatMap((one) => [one, now(one)])) this._keep(path);
  }

  /** The person is at the line that was named. Whoever comes back to this file goes on where they have left it. */
  public arrive(): void {
    this._fronts.change({ goal: null, mode: this.mode() });
  }

  public show(mode: Mode): void {
    this._fronts.change({ goal: null, mode });
    // Whoever reads one document reads the next one too. Of code that says nothing.
    if (this.modes().includes('read')) this._sizes.openMarkdown(mode === 'read' ? 'read' : 'text');
  }

  /** The file in front lies over its terminal from now on, or stands beside it. */
  public widen(wide: boolean): void {
    this._fronts.change({ wide });
  }

  /** The first line of the file that is in sight now. */
  public stay(path: string, top: number): void {
    this._tops.set(path, top);
  }

  public topOf(path: string): number {
    return this._tops.get(path) ?? 1;
  }

  /** The person knows better in which letters it is written. */
  public readIn(path: string, letters: LettersName): void {
    this._change(path, (sheet) => ({ ...sheet, letters, file: null, before: undefined, note: null }));
    void this._look(path);
    void this._compare(path);
  }

  public write(path: string, text: string): void {
    this._change(path, (sheet) => written(sheet, text));
    clearTimeout(this._keeping.get(path));
    this._keeping.set(path, setTimeout(() => { this._keep(path); }, KEEP_AFTER_MS));
  }

  /** Everything that was not saved is taken back. */
  public undo(path: string): void {
    this._change(path, undone);
    this._keep(path);
  }

  /** A box in a document. It is saved at once, unless there is more that is not saved. */
  public async tick(path: string, line: number, on: boolean): Promise<void> {
    const sheet = this._sheets().get(path) ?? newSheet(path);
    const next = ticked(textOf(sheet), line, on);
    const why = sheet.file?.locked ?? (next === null ? 'This box is not found in the file.' : null);
    if (next === null || why !== null) this._change(path, (now) => ({ ...now, note: why }));
    else if (sheet.draft !== null) this.write(path, next);
    else if (sheet.file !== null) await this._tickOnDisk(sheet.file, { words: textOf(sheet).split('\n')[line] ?? '', line, on });
  }

  /** Somebody else has written into the file meanwhile, and what the person has written is to stand there all the same. */
  public async keepMine(path: string): Promise<void> {
    this._change(path, insisted);
    await this.save(path);
  }

  /** Saves what the person sees. What is over is not to be saved. */
  public saveFront(): void {
    const path = this.path();
    if (path !== null) void this.save(path);
  }

  public async save(path: string): Promise<void> {
    const next = (this._saving.get(path) ?? Promise.resolve()).then(async () => { await this._save(path); });
    this._saving.set(path, next);
    await next;
  }

  /** When the agent has written into the file meanwhile the box is ticked in its text, as long as that line is still there. */
  private async _tickOnDisk(file: TextFile, { words, line, on }: { readonly words: string; readonly line: number; readonly on: boolean }): Promise<void> {
    const { path } = file;
    let now: TextFile = file;
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      const place = lineOf(now.text, words, line);
      const text = place === null ? null : ticked(now.text, place, on);
      if (text === null) break;
      const { told, refused } = await this._questions.ask({ kind: 'save', path, text, stamp: now.stamp, letters: now.letters });
      if (told === null) { this._change(path, (sheet) => ({ ...sheet, note: refused })); return; }
      const [{ letters }, { stamp, now: theirs }] = [now, told];
      if (stamp !== null) this._change(path, (sheet) => saved(sheet, { text, letters }, stamp));
      if (stamp !== null) { this._work.touch(path); return; }
      if (theirs === null) { this._change(path, lost); return; }
      this._change(path, (sheet) => met(sheet, theirs));
      now = theirs;
    }
    this._change(path, (sheet) => ({ ...sheet, note: 'The file has changed meanwhile. Look at it and tick the box again.' }));
  }

  private async _save(path: string): Promise<void> {
    const { draft, theirs } = this._sheets().get(path) ?? newSheet(path);
    // They have to see both first.
    if (draft === null || theirs !== null) return;
    const { told, refused } = await this._questions.ask({ kind: 'save', path, ...draft });
    this._change(path, (sheet) => {
      if (told === null) return { ...sheet, note: refused };
      if (told.stamp !== null) return saved(sheet, draft, told.stamp);
      return told.now === null ? lost(sheet) : met(sheet, told.now);
    });
    this._keep(path);
    this._work.touch(path);
  }

  private _keep(path: string): void {
    clearTimeout(this._keeping.get(path));
    this._keeping.delete(path);
    const draft = this._sheets().get(path)?.draft ?? null;
    void this._questions.ask({ kind: 'draft', path, draft: draft === null ? null : { ...draft, path } });
  }

  /** What was not saved before this page was loaded. */
  private async _findDrafts(): Promise<void> {
    const { told } = await this._questions.ask({ kind: 'drafts' });
    const isNew = ({ path }: Draft): boolean => (this._sheets().get(path)?.draft ?? null) === null;
    for (const { path, ...draft } of told?.drafts.filter(isNew) ?? []) this._sheets.update((before) => new Map(before).set(path, { ...before.get(path) ?? newSheet(path), draft, letters: draft.letters.name }));
  }

  private _bring(front: Omit<Parameters<Fronts['bring']>[0], 'mode'>): void {
    // Where nothing is there to be read this is no way to show it, and the usual one counts.
    this._fronts.bring({ ...front, mode: this._sizes.markdown() === 'read' ? 'read' : null });
    if (!this._sizes.areFilesOpen()) this._sizes.arrange({ open: true });
  }

  /** Whoever opens a file wants it as it is now, and nobody may have it any more. */
  private _lookAnew(path: string): void {
    if (!this._sheets().has(path)) this._sheets.update((before) => new Map(before).set(path, newSheet(path)));
    void this._look(path);
    this._work.touch(path);
  }

  private _lookAgain(): void {
    const path = this.path();
    if (path !== null && this._sizes.areFilesOpen() && document.visibilityState === 'visible') void this._look(path);
  }

  private async _look(path: string): Promise<void> {
    if (this._looking.has(path)) return;
    this._looking.add(path);
    const before = this._sheets().get(path) ?? newSheet(path);
    const { letters } = before;
    const { told, refused } = await this._questions.ask({ kind: 'file', path, letters, ...whichIsKnown(before) });
    this._looking.delete(path);
    this._change(path, (sheet) => {
      // The person has chosen other letters meanwhile, and that question is on its way.
      if (sheet.letters !== letters) return sheet;
      if (told === null) return { ...sheet, trouble: refused };
      if (!told.isThere) return lost(sheet);
      if (told.picture !== null) return { ...sheet, picture: told.picture, file: null, trouble: null };
      return told.file === null ? { ...sheet, trouble: null } : met(sheet, told.file);
    });
    if (this._sheets().get(path)?.letters !== letters) await this._look(path);
  }

  private async _compare(path: string): Promise<void> {
    const letters = this._sheets().get(path)?.letters ?? null;
    const { told } = await this._questions.ask({ kind: 'before', path, letters });
    this._change(path, (sheet) => (sheet.letters === letters ? { ...sheet, before: told?.text ?? null } : sheet));
  }

  private _change(path: string, how: (sheet: Sheet) => Sheet): void {
    const sheet = this._sheets().get(path);
    if (sheet === undefined) return;
    const after = how(sheet);
    // The page looks again and again, and mostly there is nothing new. Whatever hangs on the file would be drawn anew for that, and what somebody is just writing beside it would be gone.
    if (!isSameSheet(after, sheet)) this._sheets.update((before) => new Map(before).set(path, after));
  }
}
