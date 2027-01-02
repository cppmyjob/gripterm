import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { lastPart } from '@gripterm/core';
import type { Mark, RecentFile } from '@gripterm/protocol';
import { Looks } from '../look/looks';
import { carry } from './carried';
import { iconOf } from './icons';
import { MARKS } from './marks';

/** One file in a list: its name, where it lies, what is known besides, and what has become of it. */
@Component({
  selector: 'g-file-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button type="button" [attr.data-path]="path()" [attr.aria-current]="current()" [attr.data-mark]="mark()" [title]="path()" (click)="choose.emit()" (dblclick)="widen.emit()" (contextmenu)="menu.emit($event)">
      <span class="icon" aria-hidden="true" [style.color]="looks.onPaper(icon().colour)">{{ icon().sign }}</span>
      <span class="name">{{ name() }}</span>
      @if (unsaved()) { <span class="unsaved" title="Not saved yet">●</span> }
      <span class="where">{{ where() }}</span>
      @if (boxes(); as found) { <span class="more" title="Boxes that are ticked">{{ found.ticked }} of {{ found.all }}</span> }
      @if (lines(); as found) { <span class="more" title="Lines that have come and gone since the last commit"><ins>+{{ found.more }}</ins> @if (found.fewer > 0) { <del>−{{ found.fewer }}</del> }</span> }
      <span class="more">{{ time() }}</span>
      <abbr [title]="marked()?.words ?? ''">{{ marked()?.letter }}</abbr>
    </button>
  `,
  styles: `
    button { display: flex; align-items: baseline; gap: 8px; width: 100%; min-height: 28px; padding: 3px 12px; border-radius: 0; background: none; font-weight: 400; text-align: left; }
    button:hover { background: var(--field); }
    button[aria-current=true] { background: var(--pick); }
    .icon { align-self: center; }
    .name { flex: 0 1 auto; max-width: 60%; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .where { flex: 1; overflow: hidden; color: var(--dim); font-size: 12.5px; text-overflow: ellipsis; white-space: nowrap; }
    .more { flex: none; color: var(--dim); font-size: 12px; font-variant-numeric: tabular-nums; }
    ins { color: var(--plus); text-decoration: none; }
    del { margin-left: 5px; color: var(--minus); text-decoration: none; }
    abbr { flex: none; width: 14px; font: 600 12px var(--mono); text-align: center; text-decoration: none; }
    [data-mark=new] :is(.name, abbr), [data-mark=moved] :is(.name, abbr) { color: var(--git-new); }
    [data-mark=added] :is(.name, abbr) { color: var(--git-added); }
    [data-mark=changed] :is(.name, abbr) { color: var(--git-changed); }
    [data-mark=clash] :is(.name, abbr) { color: var(--git-clash); }
    [data-mark=gone] :is(.name, abbr) { color: var(--dim); }
    [data-mark=gone] .name { text-decoration: line-through; }
  `,
  host: { draggable: 'true', '(dragstart)': 'carry($event, path())' },
})
export class FileRow {
  public readonly path = input.required<string>();
  public readonly where = input('');
  public readonly mark = input<Mark | null>(null);
  public readonly boxes = input<RecentFile['boxes']>(null);
  public readonly lines = input<RecentFile['lines']>(null);
  public readonly time = input('');
  public readonly current = input(false);
  public readonly unsaved = input(false);
  public readonly choose = output();
  /** It shall have the whole width. */
  public readonly widen = output();
  /** What else can be done with it. */
  public readonly menu = output<MouseEvent>();

  protected readonly looks = inject(Looks);
  protected readonly carry = carry;
  protected readonly name = computed(() => lastPart(this.path()));
  protected readonly icon = computed(() => iconOf(this.name()));
  protected readonly marked = computed(() => { const mark = this.mark(); return mark === null ? null : MARKS[mark]; });
}
