import { ChangeDetectionStrategy, Component, type ElementRef, computed, inject, output, signal, viewChildren } from '@angular/core';
import { type Address, keyOf, sameAddress } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { howLong, wordsFor } from './words';

/** What the browser is told that somebody drags. Nobody but this list knows it, so no field takes it for a text. */
const A_TERMINAL = 'application/x-gripterm-terminal';

/** Everybody at once: who works, who waits and for how long. In the order the person gives them. */
@Component({
  selector: 'g-terminal-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <h2 id="terminals">Terminals</h2>
    <ol aria-labelledby="terminals">
      @for (terminal of desk.terminals(); track keyOf(terminal.address); let place = $index) {
        <li #row draggable="true" [class.lifted]="isLifted(terminal)" [class.gap]="gap() === place" [class.gap-after]="$last && gap() === place + 1" (dragstart)="lift($event, terminal)" (dragend)="letGo()">
          <button type="button" [attr.aria-current]="terminal === desk.chosen()" [attr.data-state]="terminal.state.kind" [title]="terminal.name" (click)="choose.emit(terminal.address)">
            <span class="place">{{ place + 1 }}</span>
            <span class="name">{{ terminal.name }}</span>
            @let agent = desk.agentOf(terminal.agent);
            @if (agent.mark; as mark) {
              <span class="agent mark" role="img" [attr.aria-label]="agent.title" [title]="agent.title" [style.background]="mark.ground" [style.color]="mark.ink">{{ mark.letters }}</span>
            } @else {
              <span class="agent">{{ agent.title }}</span>
            }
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
    li { position: relative; }
    .lifted { opacity: 0.45; }
    .gap::before, .gap-after::after { content: ""; position: absolute; z-index: 1; left: 0; right: 0; height: 3px; background: var(--ink); pointer-events: none; }
    .gap::before { top: -1px; }
    .gap-after::after { bottom: 0; }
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
    .mark { align-self: center; justify-self: end; min-width: 24px; padding: 0 4px; border-radius: 4px; font: 700 10.5px/17px var(--text); letter-spacing: 0.02em; text-align: center; }
    .state { grid-area: state; overflow: hidden; color: var(--idle); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
    .time { grid-area: time; color: var(--dim); font-size: 12px; font-variant-numeric: tabular-nums; }
    [data-state=working] .state, [data-state=starting] .state, [data-state=background] .state { color: var(--work); }
    [data-state=working]::before { border-color: var(--work) !important; background: linear-gradient(90deg, var(--work) 50%, transparent 50%); }
    [data-state=background]::before { border-color: var(--work) !important; }
    [data-state=starting]::before { border-color: var(--work) !important; border-style: dotted !important; }
    [data-state=waiting] .state { color: var(--wait); font-weight: 600; }
    [data-state=waiting]::before { border-color: var(--wait) !important; background: var(--wait); }
    [data-state=unclear]::before { border-style: dotted !important; }
    [data-state=stopped]::before { height: 2px !important; border-width: 1px !important; border-radius: 0 !important; }
    .new { display: flex; justify-content: space-between; align-items: center; margin: 12px 14px 14px; }
  `,
  host: { '(dragover)': 'over($event)', '(drop)': 'put($event)' },
})
export class TerminalList {
  public readonly choose = output<Address>();
  public readonly startNew = output();
  /** One was dragged, wherever it is now. The press that has begun that has taken the keyboard. */
  public readonly dragged = output();

  protected readonly desk = inject(Desk);
  protected readonly keyOf = keyOf;
  /** Before which row the dragged terminal would go, counted from the top; null when it would stay where it is. */
  protected readonly gap = computed(() => {
    const own = this.desk.terminals().findIndex((terminal) => this.isLifted(terminal));
    const place = this._place();
    return place === own || place === own + 1 ? null : place;
  });

  private readonly _rows = viewChildren<ElementRef<HTMLElement>>('row');
  private readonly _lifted = signal<Address | null>(null);
  private readonly _place = signal<number | null>(null);

  protected words({ state }: TerminalView): string {
    return wordsFor(state);
  }

  protected time(terminal: TerminalView): string {
    return howLong(this.desk.lasted(terminal));
  }

  protected isLifted({ address }: TerminalView): boolean {
    const lifted = this._lifted();
    return lifted !== null && sameAddress(lifted, address);
  }

  protected lift({ dataTransfer }: DragEvent, { address }: TerminalView): void {
    dataTransfer?.setData(A_TERMINAL, keyOf(address));
    this._lifted.set(address);
  }

  protected over(event: DragEvent): void {
    if (this._lifted() === null || event.dataTransfer === null) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    const rows = this._rows().map(({ nativeElement }) => nativeElement.getBoundingClientRect());
    const place = rows.findIndex(({ top, height }) => event.clientY < top + height / 2);
    this._place.set(place === -1 ? rows.length : place);
  }

  protected put(event: DragEvent): void {
    event.preventDefault();
    const [terminal, place] = [this._lifted(), this.gap()];
    this.letGo();
    if (terminal !== null && place !== null) void this.desk.ask({ kind: 'move', terminal, before: this.desk.terminals()[place]?.address ?? null });
  }

  protected letGo(): void {
    this._lifted.set(null);
    this._place.set(null);
    this.dragged.emit();
  }
}
