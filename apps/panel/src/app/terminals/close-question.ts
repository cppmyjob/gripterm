import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { inTheMiddle } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { FocusFirst } from '../look/focus-first';
import { wordsFor } from './words';

/** A press that slipped must not cost a conversation, so it is asked about while the agent is there. */
@Component({
  selector: 'g-close-question',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <section role="alertdialog" aria-labelledby="question" aria-describedby="consequence">
      <h2 id="question">Close “{{ terminal().name }}”?</h2>
      <p id="consequence">
        @if (busy()) { It is in the middle of something: {{ words() }}. }
        The agent ends, and the terminal leaves the list. The conversation can still be found with the agent itself.
      </p>
      <button type="button" class="main" gFocusFirst (click)="answer.emit(true)">Close it</button>
      <button type="button" (click)="answer.emit(false)">Keep it <kbd>Esc</kbd></button>
    </section>
  `,
  host: { '(keydown.escape)': 'answer.emit(false)' },
})
export class CloseQuestion {
  public readonly terminal = input.required<TerminalView>();
  /** True closes it. */
  public readonly answer = output<boolean>();

  protected readonly busy = computed(() => inTheMiddle(this.terminal().state));
  protected readonly words = computed(() => wordsFor(this.terminal().state));
}
