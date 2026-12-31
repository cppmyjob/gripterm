import { Injectable, computed, inject, signal } from '@angular/core';
import { placeIn, sameAddress } from '@gripterm/core';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { Sheets } from '../files/sheets';
import { Notice } from '../look/notice';
import { WhichFile } from '../look/which-file';
import type { Pointed, Spot } from './pointing';
import { keysOf } from '../look/this-system';

/** A file, or a page of the web. */
interface Goal {
  readonly path: string;
  readonly line: number | null;
}

const isOfTheWeb = (address: string): boolean => /^https?:\/\//iu.test(address);
/** The folder it lies in is not said, so any file of that name may be meant. */
const isOnlyAName = (words: string): boolean => !/[\\/]/u.test(words);
/** What a terminal tells its program by itself, after the first sign: where the mouse is, and whether somebody looks. */
const BY_ITSELF = /^\[(?:[IO]$|[<M])/u;

/** Where the words on the screen of the terminal in front lead, and the way there. */
@Injectable()
export class Leads {
  /** For the person whose mouse is over them; null when nothing there leads anywhere. */
  public readonly over = signal<string | null>(null);
  /** The file in front has come from here, and the person has neither written to the agent since nor been at another terminal. */
  public readonly isFresh = computed(() => { const from = this._from(); return from?.choices === this._desk.choices() && from.visit === this._sheets.visit(); });

  private readonly _desk = inject(Desk);
  private readonly _questions = inject(Questions);
  private readonly _sheets = inject(Sheets);
  private readonly _which = inject(WhichFile);
  private readonly _notice = inject(Notice);
  private readonly _from = signal<{ readonly visit: number | null; readonly choices: number } | null>(null);
  private _pointed: Pointed | null = null;

  /** Which files there are by these words, for each of them: on the screen, or in a document. Only where they should be: to look everywhere takes longer than a mouse stays. */
  public async find(words: readonly string[], { document = null, everywhere = false }: { readonly document?: string | null; readonly everywhere?: boolean } = {}): Promise<readonly (readonly string[])[]> {
    const terminal = this._desk.chosen();
    return terminal === null || words.length === 0 ? [] : (await this._questions.ask({ kind: 'find', terminal: terminal.address, document, words, everywhere })).told?.files ?? [];
  }

  public async point(pointed: Pointed | null): Promise<void> {
    this._pointed = pointed;
    if (pointed === null) this.over.set(null);
    const goals = pointed === null ? [] : await this._goalsOf(pointed, false);
    // The mouse may be somewhere else by now.
    if (pointed !== null && this._pointed === pointed) this.over.set(this._say(pointed, goals));
  }

  /** Goes there. When it may be several the person says which, and when it is none they hear it. */
  public async follow(pointed: Pointed, { x, y }: Spot): Promise<void> {
    const terminal = this._desk.chosen()?.address;
    const goals = await this._goalsOf(pointed, true);
    const now = this._desk.chosen()?.address;
    if (terminal === undefined || now === undefined || !sameAddress(terminal, now)) return;
    const lines = new Map(goals.map(({ path, line }) => [path, line]));
    this._which.ask({ words: pointed.words, files: [...lines.keys()], x, y, choose: (path) => { void this._open(path, lines.get(path) ?? null); } });
  }

  /** Something goes to the agent. */
  public typed(text: string): void {
    if (!BY_ITSELF.test(text.slice(1))) this._from.set(null);
  }

  private async _goalsOf({ words, line, files, addresses }: Pointed, everywhere: boolean): Promise<readonly Goal[]> {
    if (addresses.length > 0) return (await Promise.all(addresses.map(async (address) => await this._goalsBy(address, everywhere)))).flat();
    const isKnown = !everywhere || (files.length > 0 && !isOnlyAName(words));
    const [found = []] = isKnown ? [files] : await this.find([words], { everywhere: true });
    return found.map((path) => ({ path, line }));
  }

  /** An address is exact. But it may begin in the folder of the agent, and may be of something that is not opened from here. */
  private async _goalsBy(address: string, everywhere: boolean): Promise<readonly Goal[]> {
    if (isOfTheWeb(address)) return [{ path: address, line: null }];
    const place = placeIn(address);
    const [found = []] = place === null ? [] : await this.find([place.path], { everywhere });
    return found.map((path) => ({ path, line: place?.line ?? null }));
  }

  private _say({ words, addresses }: Pointed, goals: readonly Goal[]): string {
    const [first, ...more] = goals;
    if (addresses.length === 0 && (first === undefined || isOnlyAName(words))) return `${keysOf('Ctrl+click')} looks for “${words}” among all files`;
    if (first === undefined) return `There is no file here: ${addresses.join(', ')}`;
    if (more.length > 0) return `${keysOf('Ctrl+click')} shows ${goals.length} places that may be meant`;
    return `${keysOf('Ctrl+click')} opens ${first.path}${first.line === null ? '' : `, line ${first.line}`}`;
  }

  private async _open(path: string, line: number | null): Promise<void> {
    if (isOfTheWeb(path)) {
      const { refused } = await this._questions.ask({ kind: 'elsewhere', what: 'browser', path, line: null });
      this._notice.words.set(refused);
      return;
    }
    this._sheets.open(path, line);
    // The person was reading the terminal, and wants to see both. The keyboard stays there: what they write next is for the agent.
    this._sheets.widen(false);
    this._from.set({ visit: this._sheets.visit(), choices: this._desk.choices() });
  }
}
