import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { Desk } from '../desk/desk';

/** By this somebody knows an agent where there is no room for its name: its letters in its colours, or the name when it has none. */
@Component({
  selector: 'g-agent-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '{{ view().mark?.letters ?? view().title }}',
  styles: `
    :host { flex: none; color: var(--dim); font-size: 12px; }
    :host(.drawn) { min-width: 24px; padding: 0 4px; border-radius: 4px; font: 700 10.5px/17px var(--text); letter-spacing: 0.02em; text-align: center; }
  `,
  host: { role: 'img', '[attr.aria-label]': 'view().title', '[title]': 'view().title', '[class.drawn]': 'view().mark !== undefined', '[style.background]': 'view().mark?.ground', '[style.color]': 'view().mark?.ink' },
})
export class AgentMark {
  /** By its short word. */
  public readonly agent = input.required<string>();

  protected readonly view = computed(() => this._desk.agentOf(this.agent()));

  private readonly _desk = inject(Desk);
}
