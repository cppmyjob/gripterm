import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { lastPart } from '@gripterm/core';
import type { EarlierView } from '@gripterm/protocol';
import { IntoSight } from './into-sight';
import { type Pieces, inPieces } from './pieces';
import { howLong } from './words';

/** A new conversation, or one of those the agent has had in a folder. A press takes one, and the arrows do it too, while the keyboard stays in the field above. */
@Component({
  selector: 'g-conversations',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IntoSight],
  template: `
    <p><strong id="earlier">Conversations in {{ place() }}</strong>@if (active()) { <span><kbd>↑</kbd><kbd>↓</kbd> choose <kbd>Enter</kbd> start</span> }</p>
    <ul role="listbox" aria-labelledby="earlier">
      <li role="none">
        <button type="button" role="option" tabindex="-1" [attr.aria-selected]="picked() === null" [gIntoSight]="picked() === null" (click)="choose.emit(null)" (dblclick)="begin.emit()">
          <strong>New conversation</strong>
          <span class="where">{{ sought() === '' ? '' : 'called “' + sought() + '”' }}</span>
        </button>
      </li>
      @for (one of conversations(); track one.id) {
        @let called = cut(one.called);
        <li role="none">
          <button type="button" role="option" tabindex="-1" [class.named]="one.isNamed" [attr.aria-selected]="one === picked()" [gIntoSight]="one === picked()" [title]="one.called" (click)="choose.emit(one)" (dblclick)="begin.emit()">
            <span class="called">{{ called[0] }}<mark>{{ called[1] }}</mark>{{ called[2] }}</span>
            @if (one.note !== null) { @let note = cut(one.note); <span class="noted">{{ note[0] }}<mark>{{ note[1] }}</mark>{{ note[2] }}</span> }
            <time [class.open]="one.isOpen">{{ one.isOpen ? 'open now' : ago(one.agoMs) }}</time>
          </button>
        </li>
      }
    </ul>
  `,
  // The field where the person writes keeps the keyboard.
  host: { class: 'choice', '[class.active]': 'active()', '[style.--rows]': 'conversations().length + 1', '(mousedown)': '$event.preventDefault()' },
})
export class Conversations {
  public readonly conversations = input.required<readonly EarlierView[]>();
  /** Null is a new one. */
  public readonly picked = input.required<EarlierView | null>();
  public readonly folder = input.required<string>();
  /** What they were found by, and what a new one would be called. */
  public readonly sought = input.required<string>();
  /** The arrows go through this list. */
  public readonly active = input.required<boolean>();
  public readonly choose = output<EarlierView | null>();
  /** The terminal shall start with it at once. */
  public readonly begin = output();

  protected readonly ago = howLong;
  protected readonly place = computed(() => lastPart(this.folder()) || this.folder());

  protected cut(called: string): Pieces {
    return inPieces(called, this.sought());
  }
}
