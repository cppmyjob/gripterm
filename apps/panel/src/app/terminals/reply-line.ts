import { ChangeDetectionStrategy, Component, ElementRef, afterRenderEffect, inject, output } from '@angular/core';
import { needsThePerson } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { bringsFiles, carried, carries } from '../files/carried';
import { Attention } from '../look/attention';
import { HandOver } from './hand-over';
import { Replies } from './replies';
import { inWords } from './words';
import { Keys } from '../look/this-system';

const MOST_SIGNS = 500;

/** Under a file that lies over the terminal: what the agent does, and a line to write to it. It has the keyboard when the terminal would have it. */
@Component({
  selector: 'g-reply',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Keys],
  template: `
    @if (desk.chosen(); as terminal) {
      <p [class.calls]="needsThePerson(terminal)"><strong>{{ terminal.name }}</strong> {{ says(terminal) }}</p>
      <form (submit)="$event.preventDefault(); replies.send()">
        <input name="reply" #field autocomplete="off" [maxLength]="most" placeholder="Write to the agent when its turn is over" aria-label="Write to the agent" [readOnly]="replies.reply().leaves" [value]="replies.reply().words" (input)="replies.write(field.value)">
        <button type="submit" [disabled]="replies.reply().leaves">Send <kbd>Enter</kbd></button>
      </form>
      <button type="button" class="quiet" (click)="back.emit()">Show the terminal <kbd>{{ 'Alt+K' | keys }}</kbd></button>
      @if (replies.reply().refused; as why) { <p role="alert">{{ why }}</p> }
    }
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 8px 12px 8px 14px; border-top: 1px solid var(--field); background: var(--side); }
    p { flex: none; max-width: 40%; margin: 0; overflow: hidden; color: var(--dim); text-overflow: ellipsis; white-space: nowrap; }
    strong { margin-right: 6px; color: var(--ink); }
    .calls { color: var(--wait); }
    [role=alert] { flex: 1 0 100%; max-width: none; color: var(--ink); white-space: normal; user-select: text; }
    form { display: flex; flex: 1; gap: 8px; min-width: 240px; }
    input { flex: 1; min-width: 80px; }
    button { flex: none; }
  `,
  host: { '(dragover)': 'over($event)', '(drop)': 'take($event)' },
})
export class ReplyLine {
  /** The person wants to see the terminal itself. */
  public readonly back = output();

  protected readonly desk = inject(Desk);
  protected readonly replies = inject(Replies);
  protected readonly most = MOST_SIGNS;
  protected readonly needsThePerson = needsThePerson;

  private readonly _attention = inject(Attention);
  private readonly _handOver = inject(HandOver);
  private readonly _place = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  constructor() {
    afterRenderEffect(() => {
      this.desk.choices();
      if (!this._attention.amongFiles()) this._place.querySelector('input')?.focus();
    });
  }

  protected says(terminal: TerminalView): string {
    const { word, time } = inWords(terminal, this.desk.clock());
    return `${word} · ${time}`;
  }

  protected over(event: DragEvent): void {
    if (carries(event) || bringsFiles(event)) event.preventDefault();
  }

  protected take(event: DragEvent): void {
    if (carries(event)) void this._handOver.give(carried(event));
    else if (bringsFiles(event)) void this._handOver.bring([...event.dataTransfer?.files ?? []]);
  }
}
