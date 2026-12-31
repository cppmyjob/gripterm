import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { effortsWith } from '@gripterm/core';
import { Draft } from './draft';
import { Models } from './models';

/**
 * With which model the new terminal works, and how much that thinks. Both are left to the
 * agent as long as nobody chooses here. What it offers it says itself, a moment later.
 */
@Component({
  selector: 'g-model-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div>
      <label for="model">Model</label>
      <select id="model" name="model" #model (change)="draft.model.set(model.value)">
        <option value="" title="The agent takes what you have set there">Usual</option>
        @for (one of models(); track one.id) { <option [value]="one.id" [selected]="one.id === works().model?.id">{{ one.title }}</option> }
      </select>
    </div>
    <div>
      <label for="effort">Effort</label>
      <select id="effort" name="effort" #effort (change)="draft.effort.set(effort.value)">
        <option value="" title="The agent takes what you have set there">Usual</option>
        @for (one of efforts(); track one) { <option [value]="one" [selected]="one === works().effort">{{ one }}</option> }
      </select>
    </div>
  `,
  styles: `
    :host { display: grid; grid-template-columns: 1fr 1fr; gap: 0 14px; }
    label { display: block; }
    select { width: 100%; height: 34px; padding: 0 8px; border: 1px solid var(--dim); border-radius: 6px; background: var(--field); color: var(--ink); font: 14px var(--text); }
    /* In a low window every row counts, and the lists above and below need it more. */
    @media (max-height: 760px) {
      div { display: flex; align-items: center; gap: 8px; }
      select { flex: 1; min-width: 0; }
    }
  `,
})
export class ModelChoice {
  public readonly agent = input.required<string | null>();

  protected readonly draft = inject(Draft);
  protected readonly models = computed(() => this._models.of(this.agent()));
  protected readonly works = computed(() => this.draft.works(this.models()));
  protected readonly efforts = computed(() => effortsWith(this.models(), this.works().model?.id ?? null));

  private readonly _models = inject(Models);
  /** Each agent is asked once while the form is there. */
  private readonly _asked = new Set<string>();

  constructor() {
    effect(() => {
      const agent = this.agent();
      if (agent === null || this._asked.has(agent)) return;
      this._asked.add(agent);
      void this._models.ask(agent);
    });
  }
}
