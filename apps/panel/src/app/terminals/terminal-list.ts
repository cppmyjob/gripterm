import { ChangeDetectionStrategy, Component, inject, output } from '@angular/core';
import { type Address, keyOf } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { howLong, wordsFor } from './words';

/** Everybody at once: who works, who waits and for how long. */
@Component({
  selector: 'g-terminal-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 id="terminals">Terminals</h2>
    <ol aria-labelledby="terminals">
      @for (terminal of desk.terminals(); track keyOf(terminal.address); let place = $index) {
        <li>
          <button type="button" [attr.aria-current]="terminal === desk.chosen()" [attr.data-state]="terminal.state.kind" [title]="terminal.name" (click)="choose.emit(terminal.address)">
            <span class="place">{{ place + 1 }}</span>
            <span class="name">{{ terminal.name }}</span>
            <span class="agent">{{ desk.titleOf(terminal.agent) }}</span>
            <span class="state">{{ words(terminal) }}</span>
            <span class="time">{{ time(terminal) }}</span>
          </button>
        </li>
      }
    </ol>
    <button type="button" class="new" (click)="startNew.emit()">New terminal <kbd>Alt+N</kbd></button>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; background: var(--side); }
    h2 { margin: 0; padding: 14px 16px 8px; color: var(--dim); font: 600 13px/1.3 var(--text); }
    ol { flex: 0 1 auto; margin: 0; padding: 0; overflow-y: auto; list-style: none; }
    li button {
      display: grid; grid-template: "place name agent agent" auto "mark state state time" auto / 20px 1fr auto auto; gap: 3px 6px; align-items: baseline;
      width: 100%; padding: 9px 14px 10px 12px; border: 0; border-left: 4px solid transparent; border-radius: 0; background: none; color: var(--ink); text-align: left;
    }
    li button:hover { background: var(--field); }
    li button[aria-current=true] { border-left-color: var(--ink); background: var(--pick); }
    li button::before { content: ""; grid-area: mark; align-self: center; width: 10px; height: 10px; box-sizing: border-box; border: 2px solid var(--idle); border-radius: 50%; }
    .place { grid-area: place; color: var(--dim); font-size: 12px; }
    .name { grid-area: name; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .agent { grid-area: agent; color: var(--dim); font-size: 12px; }
    .state { grid-area: state; overflow: hidden; color: var(--idle); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
    .time { grid-area: time; color: var(--dim); font-size: 12px; font-variant-numeric: tabular-nums; }
    [data-state=working] .state, [data-state=starting] .state { color: var(--work); }
    [data-state=working]::before { border-color: var(--work) !important; background: linear-gradient(90deg, var(--work) 50%, transparent 50%); }
    [data-state=starting]::before { border-color: var(--work) !important; border-style: dotted !important; }
    [data-state=waiting] .state { color: var(--wait); font-weight: 600; }
    [data-state=waiting]::before { border-color: var(--wait) !important; background: var(--wait); }
    [data-state=unclear]::before { border-style: dotted !important; }
    [data-state=stopped]::before { height: 2px !important; border-width: 1px !important; border-radius: 0 !important; }
    .new { display: flex; justify-content: space-between; align-items: center; margin: 12px 14px 14px; }
  `,
})
export class TerminalList {
  public readonly choose = output<Address>();
  public readonly startNew = output();

  protected readonly desk = inject(Desk);
  protected readonly keyOf = keyOf;

  protected words({ state }: TerminalView): string {
    return wordsFor(state);
  }

  protected time(terminal: TerminalView): string {
    return howLong(this.desk.lasted(terminal));
  }
}
