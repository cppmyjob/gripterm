import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { isFirst } from './presses';
import { type Field, type WrittenDown, WritingDown } from './writing-down';

/** Which terminal this is, and what can be done with it as a whole. */
@Component({
  selector: 'g-terminal-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WritingDown],
  template: `
    @if (writing(); as field) {
      <g-writing-down [terminal]="terminal()" [first]="field" (written)="writing() !== null && written.emit($event)" />
    } @else {
      <h1><button type="button" [title]="terminal().name + '\n\nPress it to write another name (Alt+E)'" (click)="write.emit('name')">{{ terminal().name }}</button></h1>
      <button type="button" class="note" [class.none]="terminal().note === null" title="Your own words about it. They stand in the list too, until you take them away (Alt+E, then Tab)" (click)="write.emit('note')">{{ terminal().note ?? 'note' }}</button>
    }
    <p>{{ desk.agentOf(terminal().agent).title }}</p>
    <p class="folder" [title]="terminal().folder"><bdi>{{ terminal().folder }}</bdi></p>
    @if (desk.canDismiss()) { <button type="button" title="Take this off the list without an answer" (mousedown)="$event.preventDefault()" (click)="dismiss.emit()">Dismiss <kbd>Alt+S</kbd></button> }
    <button type="button" class="quiet" (click)="isFirst($event) && closing.emit()">Close</button>
  `,
  styles: `
    :host { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 0 12px 0 16px; border-bottom: 1px solid var(--field); }
    g-writing-down { flex: 0 1 auto; }
    button { flex: none; }
    h1 { display: flex; flex: 0 1 auto; min-width: 0; margin: 0 -9px; }
    /* The name is written where it stands, and so is the note. */
    h1 button, .note { flex: 0 1 auto; min-width: 0; min-height: 0; padding: 3px 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: text; }
    h1 button { background: none; font: 600 16px/1.3 var(--text); }
    .note { background: #ffffff1c; font: 400 13px/1.3 var(--text); }
    .none { background: none; color: var(--dim); }
    h1 button:hover, .note:hover { background: var(--field); }
    p { flex: none; margin: 0; overflow: hidden; color: var(--dim); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
    /* The end of a path says more than its beginning, so the beginning is what is cut. */
    .folder { flex: 1 1 0; direction: rtl; text-align: left; }
  `,
})
export class TerminalHead {
  public readonly terminal = input.required<TerminalView>();
  /** Where the person has begun to write about it; null when they do not. */
  public readonly writing = input.required<Field | null>();
  public readonly write = output<Field>();
  public readonly written = output<WrittenDown>();
  public readonly dismiss = output();
  public readonly closing = output();

  protected readonly desk = inject(Desk);
  protected readonly isFirst = isFirst;
}
