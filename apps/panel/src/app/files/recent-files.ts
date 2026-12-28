import { ChangeDetectionStrategy, Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { keyOf } from '@gripterm/core';
import type { RecentFile } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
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
}

/** The files somebody works on in this terminal, from the one that was written last. */
@Component({
  selector: 'g-recent-files',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FileRow],
  template: `
    @if (fresh() > 0) { <button type="button" class="fresh" (click)="pointed.set(false)">{{ fresh() }} new</button> }
    @for (file of shown().rows; track file.path) {
      <g-file-row [path]="file.path" [where]="where(file)" [mark]="file.mark" [boxes]="file.boxes" [lines]="file.lines" [time]="time(file)" [current]="file.path === sheets.front()?.path" [unsaved]="sheets.unsaved().includes(file.path)" (choose)="sheets.open(file.path)" (widen)="sheets.widen(true)" (menu)="menu.ask({ path: file.path, isFolder: false, stands: 'list' }, $event)" />
    } @empty {
      <p>{{ work.refused() ?? (work.now() === null ? 'Looking…' : 'Nothing was written here yet. A file the agent writes appears by itself.') }}</p>
    }
  `,
  styles: `
    p { margin: 0; padding: 12px 14px; color: var(--dim); }
    .fresh { position: sticky; z-index: 1; top: 0; width: 100%; min-height: 24px; border-radius: 0; background: var(--bar); color: #fff; }
  `,
  host: { '(pointermove)': 'pointed.set(true)', '(pointerleave)': 'pointed.set(false)' },
})
export class RecentFiles {
  protected readonly work = inject(FolderWork);
  protected readonly sheets = inject(Sheets);
  protected readonly menu = inject(FileMenu);
  /** While the mouse is over the list it stays as it is: a row that slips away from under it is another file. */
  protected readonly pointed = signal(false);
  protected readonly shown = linkedSignal<{ readonly now: List; readonly held: boolean }, List>({
    source: () => ({ now: this._now(), held: this.pointed() }),
    // Another terminal has other files, and nobody holds on to those of the one before.
    computation: ({ now, held }, before) => (held && before?.value.terminal === now.terminal && before.value.rows.length > 0 ? before.value : now),
  });
  /** Those that have come or were written again since then. */
  protected readonly fresh = computed(() => {
    const seen = new Map(this.shown().rows.map(({ path, since }) => [path, since]));
    return this._now().rows.filter(({ path, since }) => since - (seen.get(path) ?? -Infinity) > SAME_MOMENT_MS).length;
  });

  private readonly _desk = inject(Desk);
  private readonly _now = computed<List>(() => {
    const terminal = this._desk.chosen();
    return { terminal: terminal === null ? '' : keyOf(terminal.address), rows: (this.work.now()?.recent ?? []).map((file) => ({ ...file, since: this.work.since(file.agoMs) })) };
  });

  protected where({ path }: RecentFile): string {
    return placeOf(path, this.work.folders());
  }

  protected time({ since }: Row): string {
    return howLong(this.work.ago(since));
  }
}
