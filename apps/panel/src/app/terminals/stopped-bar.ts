import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { TerminalState } from '@gripterm/core';
import { FocusFirst } from '../look/focus-first';
import { isFirst } from './presses';
import { wordsFor } from './words';

/** The program of a terminal has ended. Its last screen stays, and this says why and what can be done. */
@Component({
  selector: 'g-stopped-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <p role="status">{{ words() }}</p>
    <button type="button" class="main" [gFocusFirst]="free()" (click)="restart.emit(false)">Go on</button>
    <button type="button" (click)="restart.emit(true)">Start over</button>
    <button type="button" (click)="isFirst($event) && closing.emit()">Close</button>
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
  protected readonly words = computed(() => this.state().why ?? `The agent has ${wordsFor(this.state())}.`);
}
