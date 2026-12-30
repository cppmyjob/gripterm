import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import type { TerminalState } from '@gripterm/core';
import { Attention } from '../look/attention';
import { FocusFirst } from '../look/focus-first';
import { isFirst } from './presses';
import { wordsFor } from './words';

/** Whoever has not pressed a key for so long is not in the middle of a sentence. */
const PAUSE_MS = 1000;

/** The program of a terminal has ended. Its last screen stays, and this says why and what can be done. */
@Component({
  selector: 'g-stopped-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <p role="status">{{ words() }}</p>
    @if (state().isRefused) {
      <button type="button" class="main" [gFocusFirst]="free() && isCalm()" (keydown.space)="$event.preventDefault()" (click)="isFirst($event) && closing.emit()">Close</button>
      <button type="button" (click)="restart.emit(false)">Ask again</button>
    } @else {
      <button type="button" class="main" [gFocusFirst]="free() && isCalm()" (click)="restart.emit(false)">Go on</button>
      <button type="button" (click)="restart.emit(true)">Start over</button>
      <button type="button" (click)="isFirst($event) && closing.emit()">Close</button>
    }
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 12px 10px 16px; background: var(--side); }
    p { flex: 1 1 260px; margin: 0; }
  `,
})
export class StoppedBar {
  public readonly state = input.required<Extract<TerminalState, { kind: 'stopped' }>>();
  /** The person is not writing somewhere else. */
  public readonly free = input.required<boolean>();
  /** With the same conversation, or true for a new one. */
  public readonly restart = output<boolean>();
  public readonly closing = output();

  protected readonly isFirst = isFirst;
  /** The agent may end while the person still types. The rest of their sentence must not press a button, and closing this terminal would send it to the next one. */
  protected readonly isCalm = signal(false);
  protected readonly words = computed(() => {
    const state = this.state();
    return state.why ?? (state.isRefused === true ? 'The agent has not started.' : `The agent has ${wordsFor(state)}.`);
  });

  private readonly _attention = inject(Attention);
  private _next: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    this._wait();
    inject(DestroyRef).onDestroy(() => { clearTimeout(this._next); });
  }

  private _wait(): void {
    const left = this._attention.keyAt + PAUSE_MS - Date.now();
    if (left > 0) this._next = setTimeout(() => { this._wait(); }, left);
    else this.isCalm.set(true);
  }
}
