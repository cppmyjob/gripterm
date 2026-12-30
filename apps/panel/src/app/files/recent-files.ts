import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { keyOf } from '@gripterm/core';
import type { RecentFile } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { OpenCommits } from '../git/open-commits';
import { howLong } from '../terminals/words';
import { FileMenu } from './file-menu';
import { FileRow } from './file-row';
import { placeOf } from './places';
import { Sheets } from './sheets';
import { FolderWork } from './work';

/** Two answers about one moment may differ by that much: each of them was some time on its way. */
const SAME_MOMENT_MS = 1000;

interface Row extends RecentFile {
  readonly since: number;
}
interface List {
  readonly terminal: string;
  readonly rows: readonly Row[];
  /** Of the last commits of the person. */
  readonly committed: readonly Row[];
}

/** What somebody works on where this terminal is, from the file that was written last. The files of the last commits are folded away below. */
@Component({
  selector: 'g-recent-files',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FileRow],
  template: `
    @if (fresh() > 0) { <button type="button" class="fresh" (click)="pointed.set(false)">{{ fresh() }} new</button> }
    @if (shown().rows.length === 0) { <p>{{ work.refused() ?? none() }}</p> }
    @for (part of parts(); track part.isPast) {
      @if (part.isPast) {
        <button type="button" class="past" [attr.aria-expanded]="open.lastOnes()" (click)="open.lastOnes.set(!open.lastOnes())">
          <span class="turns" aria-hidden="true">›</span><span>From your last commits</span><small>{{ shown().committed.length }}</small>
        </button>
      }
      @for (file of part.rows; track file.path) {
        <g-file-row [path]="file.path" [where]="where(file)" [mark]="file.mark" [boxes]="file.boxes" [lines]="file.lines" [time]="time(file)" [current]="file.path === sheets.path()" [unsaved]="sheets.unsaved().includes(file.path)" (choose)="sheets.open(file.path)" (widen)="sheets.widen(true)" (menu)="menu.ask({ path: file.path, isFolder: false, stands: 'list' }, $event)" />
      }
    }
  `,
  styles: `
    p { margin: 0; padding: 12px 14px; color: var(--dim); }
    .past { display: flex; align-items: baseline; gap: 8px; width: 100%; min-height: 28px; padding: 3px 12px; border-radius: 0; background: none; color: var(--dim); font-weight: 400; text-align: left; }
    .past:hover { background: var(--field); }
    .past small { font-size: 12px; font-variant-numeric: tabular-nums; }
    .turns { flex: none; align-self: center; width: 16px; margin-top: -4px; font-size: 15px; line-height: 16px; text-align: center; }
    [aria-expanded=true] .turns { transform: rotate(90deg); }
  `,
  host: { '(pointermove)': 'pointed.set(true)', '(pointerleave)': 'pointed.set(false)' },
})
export class RecentFiles {
  protected readonly work = inject(FolderWork);
  protected readonly sheets = inject(Sheets);
  protected readonly menu = inject(FileMenu);
  protected readonly open = inject(OpenCommits);
  /** While the mouse is over the list it stays as it is: a row that slips away from under it is another file. */
  protected readonly pointed = signal(false);
  protected readonly shown = linkedSignal<{ readonly now: List; readonly held: boolean }, List>({
    source: () => ({ now: this._now(), held: this.pointed() }),
    // Another terminal has other files, and nobody holds on to those of the one before.
    computation: ({ now, held }, before) => (held && before?.value.terminal === now.terminal && before.value.rows.length + before.value.committed.length > 0 ? before.value : now),
  });
  protected readonly parts = computed(() => {
    const { rows, committed } = this.shown();
    return [{ isPast: false, rows }, ...committed.length > 0 ? [{ isPast: true, rows: this.open.lastOnes() ? committed : [] }] : []];
  });
  /** What stands there when the list is empty. */
  protected readonly none = computed(() => {
    if (this.work.now() === null) return 'Looking…';
    // Subversion is not asked, and of a folder that nobody keeps nobody knows how it was before.
    if (this.work.folders().some(({ keeper }) => keeper !== 'git')) return 'What has changed is seen only where git keeps the files. A file that an agent writes appears by itself.';
    return 'Nothing is changed here now. A file that is written appears by itself.';
  });
  /** Those that have come or were written again since then. */
  protected readonly fresh = computed(() => {
    const seen = new Map(this.shown().rows.map(({ path, since }) => [path, since]));
    return this._now().rows.filter(({ path, since }) => since - (seen.get(path) ?? -Infinity) > SAME_MOMENT_MS).length;
  });

  private readonly _desk = inject(Desk);
  private readonly _now = computed<List>(() => {
    const terminal = this._desk.chosen();
    const all = (this.work.now()?.recent ?? []).map((file) => ({ ...file, since: this.work.since(file.agoMs) }));
    return { terminal: terminal === null ? '' : keyOf(terminal.address), rows: all.filter(({ committed }) => committed !== true), committed: all.filter(({ committed }) => committed === true) };
  });

  protected where({ path }: RecentFile): string {
    return placeOf(path, this.work.folders());
  }

  protected time({ since }: Row): string {
    return howLong(this.work.ago(since));
  }
}
