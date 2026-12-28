import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { Desk } from '../desk/desk';
import { FocusFirst } from '../look/focus-first';

/** Windows puts a path into quotes when it copies one. */
const asCopied = (folder: string): string => folder.trim().replace(/^"(.*)"$/u, '$1');

/** Asks for the three things a terminal needs. */
@Component({
  selector: 'g-new-terminal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <form aria-labelledby="new" (submit)="$event.preventDefault(); start(name.value)">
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
      <div class="folder">
        <input id="folder" name="folder" #folder autocomplete="off" spellcheck="false" list="folders" [value]="place()" (input)="place.set(folder.value)">
        <button type="button" (click)="browse(folder)">Browse…</button>
      </div>
      <datalist id="folders">
        @for (known of folders(); track known) { <option [value]="known"></option> }
      </datalist>
      @if (picked() === null) { <p role="alert">None of these agents is on this computer. Install one and start Gripterm again.</p> }
      @if (refused() !== null) { <p role="alert">{{ refused() }}</p> }
      <footer>
        <button type="submit" class="main" [disabled]="picked() === null || pending()">Start</button>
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
  /** Asked for, and not answered yet. A folder far away may take its time. */
  protected readonly pending = signal(false);
  protected readonly agents = computed(() => this.desk.letter()?.agents ?? []);
  protected readonly picked = computed(() => this.wanted() ?? this.agents().find(({ found }) => found)?.kind ?? null);
  /** Whoever wants another terminal mostly wants it beside the one in front. Taken once: the agent there may move, and the person is writing here. */
  protected readonly place = signal(this.desk.chosen()?.folder ?? this.desk.letter()?.folder ?? '');
  protected readonly folders = computed(() => [...new Set(this.desk.terminals().map(({ folder }) => folder))]);

  private _gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this._gone = true;
      this.desk.stopBrowsing();
    });
  }

  /** Pressed again it opens anew: the program closes the window of the first time, and that brings back nothing. */
  protected async browse(field: HTMLInputElement): Promise<void> {
    this.refused.set(null);
    const { folder, refused } = await this.desk.browse(asCopied(this.place()));
    if (this._gone) return;
    this.refused.set(refused);
    if (folder === null) return;
    this.place.set(folder);
    field.focus();
  }

  protected async start(name: string): Promise<void> {
    const agent = this.picked();
    if (agent === null || this.pending()) return;
    this.refused.set(null);
    this.pending.set(true);
    const { refused, opened } = await this.desk.ask({ kind: 'open', name, agent, folder: asCopied(this.place()) });
    // The person has gone on to something else, or the first terminal has taken the place of this form.
    if (this._gone) return;
    this.pending.set(false);
    this.refused.set(refused);
    if (refused !== null) return;
    if (opened !== null) this.desk.choose(opened);
    this.done.emit();
  }
}
