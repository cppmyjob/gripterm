import { Injectable, computed, inject, signal } from '@angular/core';
import { type Arrangement, type DIALS, FILES_WIDTH, LIST_WIDTH, type ListArrangement, type Settings, USUAL_SETTINGS, type Way } from '@gripterm/core';
import { CONNECTION } from '../connection/connection';

const PERCENT = 100;
const within = (width: number, { least, most }: { readonly least: number; readonly most: number }): number => Math.round(Math.min(most, Math.max(least, width)));

/** How big things are in this window, and how they open. The program counts and remembers: the page asks for a step and draws what it is told. */
@Injectable()
export class Sizes {
  /** Null until the program has said it. */
  public readonly now = computed(() => this._now());
  /** How large everything is but the terminals. The points of the screen do not know of that. */
  public readonly scale = computed(() => (this._now() ?? USUAL_SETTINGS).rest / PERCENT);
  /** Where the files are. While somebody pulls at their edge the program does not know it yet. */
  public readonly files = computed<Arrangement>(() => {
    const { files } = this._now() ?? USUAL_SETTINGS;
    return { ...files, width: this._pulled() ?? files.width };
  });
  /** How the list of terminals stands. Its edge may be in the hand of somebody too, and what the person has chosen there is so at once. */
  public readonly list = computed<ListArrangement>(() => this._list() ?? this._now()?.list ?? { width: LIST_WIDTH.usual });
  /** Somebody looks at the files, however wide they are. */
  public readonly areFilesOpen = computed(() => this.files().open);
  /** How the next Markdown file opens. */
  public readonly markdown = computed(() => (this._now() ?? USUAL_SETTINGS).markdown);

  private readonly _connection = inject(CONNECTION);
  private readonly _now = signal<Settings | null>(null);
  private readonly _pulled = signal<number | null>(null);
  /** As it is to be, until the program has heard of it. */
  private readonly _list = signal<ListArrangement | null>(null);

  constructor() {
    this._connection.onLetter((letter) => {
      if (letter.kind !== 'settings') return;
      this._now.set(letter.settings);
      this._pulled.set(null);
      this._list.set(null);
    });
  }

  public turn(setting: keyof typeof DIALS, way: Way): void {
    this._connection.send({ kind: 'turn', setting, way });
  }

  /** The files are that wide for now. The program hears of it when somebody lets go. */
  public pull(width: number): void {
    this._pulled.set(within(width, FILES_WIDTH));
  }

  /** And so is the list. */
  public pullList(width: number): void {
    this._list.set({ ...this.list(), width: within(width, LIST_WIDTH) });
  }

  public arrangeList(change: Partial<ListArrangement>): void {
    const list = { ...this.list(), ...change };
    this._list.set(list);
    this._connection.send({ kind: 'arrange-list', list });
  }

  public arrange(change: Partial<Arrangement>): void {
    this._connection.send({ kind: 'arrange', files: { ...this.files(), ...change } });
  }

  public openMarkdown(opens: Settings['markdown']): void {
    if (opens !== this.markdown()) this._connection.send({ kind: 'markdown', opens });
  }
}
