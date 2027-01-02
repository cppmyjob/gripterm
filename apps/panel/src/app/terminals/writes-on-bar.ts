import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { MOST_ALONE } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { isFirst } from './presses';

/** An agent has written to another one again and again, and nobody has said a word to it meanwhile. The next message waits here for the person. */
@Component({
  selector: 'g-writes-on-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p role="status" [title]="asks().words">It has written to "{{ asks().name }}" {{ times }} times without a word from you. The next message waits, and your next word to this agent sends it too: <strong>{{ asks().words }}</strong></p>
    <button type="button" class="main" (mousedown)="$event.preventDefault()" (click)="isFirst($event) && answer(true)">Let it go on</button>
    <button type="button" (mousedown)="$event.preventDefault()" (click)="isFirst($event) && answer(false)">Do not send it</button>
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 12px 10px 16px; border-left: 4px solid var(--calls); background: var(--side); }
    p { display: -webkit-box; flex: 1 1 260px; margin: 0; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow-wrap: anywhere; }
  `,
})
export class WritesOnBar {
  public readonly terminal = input.required<TerminalView>();
  public readonly asks = input.required<NonNullable<TerminalView['asks']>>();

  protected readonly times = MOST_ALONE;
  protected readonly isFirst = isFirst;

  private readonly _desk = inject(Desk);

  protected answer(allowed: boolean): void {
    const { address: terminal } = this.terminal();
    void this._desk.ask({ kind: 'let-write', terminal, to: this.asks().to, allowed });
    // The person goes on in the terminal.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    this._desk.choose(terminal);
  }
}
