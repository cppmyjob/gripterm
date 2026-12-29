import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { lastPart } from '@gripterm/core';
import type { VisitedView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { IntoSight } from './into-sight';
import { type Pieces, inPieces } from './pieces';
import { howLong } from './words';

/** Folders in which terminals were started. A press takes one, and the arrows do it too, while the keyboard stays in the fields. */
@Component({
  selector: 'g-visited-folders',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IntoSight],
  template: `
    <p><strong id="visited">Recent folders</strong>@if (active()) { <span><kbd>↑</kbd><kbd>↓</kbd> choose <kbd>Enter</kbd> start</span> }</p>
    <ul role="listbox" aria-labelledby="visited">
      @for (one of folders(); track one.folder) {
        @let name = nameOf(one);
        @let where = whereOf(one);
        <li role="none">
          <button type="button" role="option" tabindex="-1" [attr.aria-selected]="one === picked()" [gIntoSight]="one === picked()" [title]="one.folder" (click)="choose.emit(one.folder)" (dblclick)="begin.emit()">
            <strong>{{ name[0] }}<mark>{{ name[1] }}</mark>{{ name[2] }}</strong>
            <span class="where">{{ where[0] }}<mark>{{ where[1] }}</mark>{{ where[2] }}</span>
            <time>{{ one.agoMs === null ? '' : ago(one.agoMs) }}</time>
          </button>
          <button type="button" class="quiet" tabindex="-1" aria-label="Take it off this list" title="Take it off this list. Nothing happens to the folder." (click)="forget(one)">×</button>
        </li>
      }
    </ul>
  `,
  // The field where the person writes keeps the keyboard.
  host: { class: 'choice', '[class.active]': 'active()', '[style.--rows]': 'folders().length', '(mousedown)': '$event.preventDefault()' },
})
export class VisitedFolders {
  public readonly folders = input.required<readonly VisitedView[]>();
  public readonly picked = input.required<VisitedView | null>();
  /** What they were found by. */
  public readonly sought = input.required<string>();
  /** The arrows go through this list. */
  public readonly active = input.required<boolean>();
  public readonly choose = output<string>();
  /** The terminal shall start there at once. */
  public readonly begin = output();

  protected readonly ago = howLong;

  private readonly _desk = inject(Desk);

  protected nameOf({ folder }: VisitedView): Pieces {
    return inPieces(lastPart(folder) || folder, this.sought());
  }

  protected whereOf({ folder }: VisitedView): Pieces {
    return inPieces(folder.slice(0, Math.max(0, folder.lastIndexOf(lastPart(folder)))).replace(/(?<=[^:])[\\/]$/u, ''), this.sought());
  }

  protected forget({ folder }: VisitedView): void {
    void this._desk.ask({ kind: 'forget-folder', folder });
  }
}
