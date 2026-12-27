import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { Desk } from '../desk/desk';
import { FocusFirst } from '../look/focus-first';

/** Asks for the three things a terminal needs. */
@Component({
  selector: 'g-new-terminal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <form aria-labelledby="new" (submit)="$event.preventDefault(); start(name.value, folder.value)">
      <h2 id="new">New terminal</h2>
      <label for="name">Name</label>
      <input id="name" name="name" #name gFocusFirst autocomplete="off" maxlength="60" placeholder="Empty: the name of the folder">
      <fieldset>
        <legend>Agent</legend>
        @for (agent of agents(); track agent.kind) {
          <label>
            <input type="radio" name="agent" [checked]="agent.kind === picked()" [disabled]="!agent.found" (change)="wanted.set(agent.kind)">
            {{ agent.title }}
            @if (!agent.found) { <small>not on this computer</small> }
          </label>
        }
      </fieldset>
      <label for="folder">Folder</label>
      <input id="folder" name="folder" #folder autocomplete="off" spellcheck="false" list="folders" [value]="nearby()">
      <datalist id="folders">
        @for (known of folders(); track known) { <option [value]="known"></option> }
      </datalist>
      @if (picked() === null) { <p role="alert">None of these agents is on this computer. Install one and start Gripterm again.</p> }
      @if (refused() !== null) { <p role="alert">{{ refused() }}</p> }
      <footer>
        <button type="submit" class="main" [disabled]="picked() === null">Start</button>
        @if (canLeave()) { <button type="button" (click)="done.emit()">Cancel <kbd>Esc</kbd></button> }
      </footer>
    </form>
  `,
  host: { '(keydown.escape)': 'canLeave() && done.emit()' },
})
export class NewTerminal {
  /** There is something to go back to. */
  public readonly canLeave = input.required<boolean>();
  public readonly done = output();

  protected readonly desk = inject(Desk);
  protected readonly wanted = signal<string | null>(null);
  protected readonly refused = signal<string | null>(null);
  protected readonly agents = computed(() => this.desk.letter()?.agents ?? []);
  protected readonly picked = computed(() => this.wanted() ?? this.agents().find(({ found }) => found)?.kind ?? null);
  /** Whoever wants another terminal mostly wants it beside the one in front. */
  protected readonly nearby = computed(() => this.desk.chosen()?.folder ?? this.desk.letter()?.folder ?? '');
  protected readonly folders = computed(() => [...new Set(this.desk.terminals().map(({ folder }) => folder))]);

  private _gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => { this._gone = true; });
  }

  protected async start(name: string, folder: string): Promise<void> {
    const agent = this.picked();
    if (agent === null) return;
    this.refused.set(null);
    const refused = await this.desk.ask({ kind: 'open', name, agent, folder });
    // The first terminal has taken the place of this form already.
    if (this._gone) return;
    if (refused === null) this.done.emit();
    else this.refused.set(refused);
  }
}
