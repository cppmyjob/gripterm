import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import type { Commit, CommittedFile } from '@gripterm/protocol';
import { FileMenu } from '../files/file-menu';
import { FileRow } from '../files/file-row';
import { placeOf } from '../files/places';
import { Sheets } from '../files/sheets';
import { FolderWork } from '../files/work';
import { when } from '../terminals/words';
import { type Content, OpenCommits } from './open-commits';

/** Where a commit lies: only here, only on the server, or in both places. */
type Lies = 'both' | 'here' | 'there';
const SIGNS: Readonly<Record<Lies, { readonly sign: string; readonly words: string }>> = {
  here: { sign: '↑', words: 'Not on the server yet' },
  there: { sign: '↓', words: 'Not here yet' },
  both: { sign: '', words: '' },
};

/** One commit. A press shows which files it has changed, and one on a file what it has changed in it. */
@Component({
  selector: 'g-commit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FileRow],
  template: `
    <button type="button" class="commit" [attr.aria-expanded]="content() !== undefined" [title]="about()" (click)="open.turn(folder(), commit())">
      <span class="turns" aria-hidden="true">›</span>
      <span class="title">{{ commit().title }}</span>
      <span class="more">{{ commit().author }}</span>
      <span class="more">{{ time() }}</span>
      <abbr [title]="signs[lies()].words">{{ signs[lies()].sign }}</abbr>
    </button>
    @if (content() !== undefined) {
      <div class="files">
        @for (file of told()?.files ?? []; track file.path) {
          <g-file-row [path]="file.path" [where]="where(file)" [mark]="file.mark" [current]="open.isInFront(commit(), file)" (choose)="open.show(folder(), commit(), file)" (widen)="sheets.widen(true)" (menu)="menu.ask({ path: file.path, isFolder: false, stands: 'list' }, $event)" />
        } @empty {
          <p>{{ says() }}</p>
        }
        @if (left() > 0) { <p>and {{ left() }} more files</p> }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .commit { display: flex; align-items: baseline; gap: 8px; width: 100%; min-height: 28px; padding: 3px 12px; border-radius: 0; background: none; font-weight: 400; text-align: left; }
    .commit:hover { background: var(--field); }
    .turns { flex: none; align-self: center; width: 16px; margin-top: -4px; color: var(--dim); font-size: 15px; line-height: 16px; text-align: center; }
    [aria-expanded=true] .turns { transform: rotate(90deg); }
    .title { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .more { flex: none; max-width: 30%; overflow: hidden; color: var(--dim); font-size: 12px; font-variant-numeric: tabular-nums; text-overflow: ellipsis; white-space: nowrap; }
    abbr { flex: none; width: 14px; color: var(--work); font: 600 12px var(--mono); text-align: center; text-decoration: none; }
    .files { padding-left: 24px; }
    p { margin: 0; padding: 4px 12px; color: var(--dim); }
  `,
})
export class CommitRow {
  public readonly folder = input.required<string>();
  public readonly commit = input.required<Commit>();
  public readonly lies = input.required<Lies>();
  /** When the list was heard, by the clock of this page. */
  public readonly at = input.required<number>();

  protected readonly open = inject(OpenCommits);
  protected readonly sheets = inject(Sheets);
  protected readonly menu = inject(FileMenu);
  protected readonly signs = SIGNS;
  protected readonly content = computed<Content | undefined>(() => this.open.of(this.folder(), this.commit()));
  protected readonly told = computed(() => { const content = this.content() ?? null; return typeof content === 'string' ? null : content; });
  protected readonly left = computed(() => { const told = this.told(); return told === null ? 0 : told.inAll - told.files.length; });
  protected readonly time = computed(() => when(this.at() - this.commit().agoMs, this._work.clock()));
  protected readonly about = computed(() => { const { id, title, author, agoMs } = this.commit(); return `${title}\n${author}, ${new Date(this.at() - agoMs).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}\n${id}`; });

  private readonly _work = inject(FolderWork);

  protected where({ path }: CommittedFile): string {
    return placeOf(path, [{ path: this.folder() }]);
  }

  protected says(): string {
    const content = this.content();
    return typeof content === 'string' ? content : content === null ? 'Looking…' : 'No file was changed in it.';
  }
}
