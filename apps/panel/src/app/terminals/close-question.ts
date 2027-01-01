import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { inTheMiddle } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { FocusFirst } from '../look/focus-first';
import { wordsFor } from './words';

/** The second press of a double click comes sooner, and nobody has read the question by then. */
const READ_AFTER_MS = 400;

/** What an agent is in the middle of would be lost, so it is asked about first: right below the button, where the mouse is. A press beside the question keeps the terminal. */
@Component({
  selector: 'g-close-question',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <button type="button" class="beside" tabindex="-1" aria-label="Keep it" (click)="press(false, $event)"></button>
    <section role="alertdialog" aria-labelledby="question" aria-describedby="consequence">
      <h2 id="question">Close “{{ terminal().name }}”?</h2>
      <p id="consequence">{{ words() }}</p>
      <button type="button" class="quiet" (click)="press(false, $event)">Keep it <kbd>Esc</kbd></button>
      <button type="button" class="main" gFocusFirst (click)="press(true, $event)">Close it <kbd>Enter</kbd></button>
    </section>
  `,
  styles: `
    :host { position: absolute; z-index: 1; inset: 0; }
    .beside { position: absolute; inset: 0; width: 100%; height: 100%; border-radius: 0; cursor: default; }
    .beside, .beside:hover { background: none; }
    section { position: absolute; top: 40px; right: 12px; display: grid; grid-template-columns: 1fr auto auto; gap: 8px; width: 340px; max-width: calc(100% - 24px); padding: 14px; border: 1px solid var(--bar); border-radius: 10px; background: var(--side); box-shadow: 0 10px 28px var(--shade); }
    section::before { position: absolute; top: -7px; right: 28px; width: 12px; height: 12px; border: 1px solid var(--bar); border-width: 1px 0 0 1px; background: var(--side); content: ''; transform: rotate(45deg); }
    h2, p { grid-column: 1 / -1; margin: 0; }
    h2 { overflow: hidden; font: 600 15px/1.3 var(--text); text-overflow: ellipsis; }
    p { margin-bottom: 4px; color: var(--idle); font-size: 13px; }
    .quiet { grid-column: 2; }
  `,
  host: { '(keydown.escape)': 'answer.emit(false)' },
})
export class CloseQuestion {
  public readonly terminal = input.required<TerminalView>();
  /** True closes it. */
  public readonly answer = output<boolean>();

  /** Its turn may end while the person reads this. */
  protected readonly words = computed(() => {
    const { state } = this.terminal();
    return inTheMiddle(state) ? `It is in the middle of something: ${wordsFor(state)}. What it does now is lost.` : 'It is not busy any more, so nothing is lost.';
  });

  private readonly _askedAt = Date.now();

  /** A key that is pressed on a button makes a click that no mouse has made, and whoever presses it has seen where they are. */
  protected press(sure: boolean, { detail }: MouseEvent): void {
    if (detail === 0 || Date.now() - this._askedAt >= READ_AFTER_MS) this.answer.emit(sure);
  }
}
