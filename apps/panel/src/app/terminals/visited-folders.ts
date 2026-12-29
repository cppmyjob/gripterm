import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { lastPart } from '@gripterm/core';
import type { VisitedView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { howLong } from './words';

/** A text in three pieces: before what is sought, that, and after it. */
type Pieces = readonly [string, string, string];

/** Folders in which terminals were started. A press takes one, and the arrows do it too, while the keyboard stays in the fields. */
@Component({
  selector: 'g-visited-folders',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p><strong id="visited">Recent folders</strong><span><kbd>↑</kbd><kbd>↓</kbd> choose <kbd>Enter</kbd> start</span></p>
    <ul role="listbox" aria-labelledby="visited">
      @for (one of folders(); track one.folder) {
        @let name = nameOf(one);
        @let where = whereOf(one);
        <li role="none">
          <button type="button" role="option" tabindex="-1" [attr.aria-selected]="one === picked()" [title]="one.folder" (click)="choose.emit(one.folder)" (dblclick)="begin.emit()">
            <strong>{{ name[0] }}<mark>{{ name[1] }}</mark>{{ name[2] }}</strong>
            <span class="where">{{ where[0] }}<mark>{{ where[1] }}</mark>{{ where[2] }}</span>
            <time>{{ one.agoMs === null ? '' : ago(one.agoMs) }}</time>
          </button>
          <button type="button" class="quiet" tabindex="-1" aria-label="Take it off this list" title="Take it off this list. Nothing happens to the folder." (click)="forget(one)">×</button>
        </li>
      }
    </ul>
  `,
  styles: `
    :host { display: block; margin-top: 2px; }
    p { display: flex; align-items: baseline; justify-content: space-between; margin: 0; padding: 0 10px 4px; color: var(--dim); font-size: 12px; }
    kbd { margin: 0 2px; }
    ul { margin: 0; padding: 0; list-style: none; }
    li { position: relative; display: flex; align-items: center; border-radius: 6px; }
    li:hover { background: var(--field); }
    li:has([aria-selected=true]) { background: var(--pick); }
    li:has([aria-selected=true])::before { position: absolute; inset: 0 auto 0 0; width: 3px; border-radius: 2px; background: #fff; content: ''; }
    [role=option] { display: flex; flex: 1; align-items: center; gap: 10px; min-width: 0; min-height: 32px; padding: 0 0 0 10px; background: none; font: 14px/1.3 var(--text); text-align: left; }
    [role=option] strong { flex: none; max-width: 60%; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .where { flex: 1; overflow: hidden; color: var(--dim); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
    time { flex: none; color: var(--dim); font-size: 12px; font-variant-numeric: tabular-nums; }
    mark { background: none; color: var(--work); }
    li .quiet { min-height: 24px; margin: 0 2px; padding: 0 7px; font-size: 14px; opacity: 0; }
    li:is(:hover, :has([aria-selected=true])) .quiet { opacity: 1; }
  `,
  // The field where the person writes keeps the keyboard.
  host: { '(mousedown)': '$event.preventDefault()' },
})
export class VisitedFolders {
  public readonly folders = input.required<readonly VisitedView[]>();
  public readonly picked = input.required<VisitedView | null>();
  /** What they were found by. */
  public readonly sought = input.required<string>();
  public readonly choose = output<string>();
  /** The terminal shall start there at once. */
  public readonly begin = output();

  protected readonly ago = howLong;

  private readonly _desk = inject(Desk);

  protected nameOf({ folder }: VisitedView): Pieces {
    return this._cut(lastPart(folder) || folder);
  }

  protected whereOf({ folder }: VisitedView): Pieces {
    return this._cut(folder.slice(0, Math.max(0, folder.lastIndexOf(lastPart(folder)))).replace(/(?<=[^:])[\\/]$/u, ''));
  }

  protected forget({ folder }: VisitedView): void {
    void this._desk.ask({ kind: 'forget-folder', folder });
  }

  private _cut(text: string): Pieces {
    const at = this.sought() === '' ? -1 : text.toLowerCase().indexOf(this.sought().toLowerCase());
    return at === -1 ? [text, '', ''] : [text.slice(0, at), text.slice(at, at + this.sought().length), text.slice(at + this.sought().length)];
  }
}
