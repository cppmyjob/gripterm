import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, input, output, signal } from '@angular/core';
import { samePath } from '@gripterm/core';
import type { VisitedView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { FocusFirst } from '../look/focus-first';
import { VisitedFolders } from './visited-folders';

/** Windows puts a path into quotes when it copies one. */
const asCopied = (folder: string): string => folder.trim().replace(/^"(.*)"$/u, '$1');
/** It begins where a disk begins, so it is a path and not a part of a name. */
const FROM_THE_BEGINNING = /^(?:[a-z]:|[\\/~])/iu;
const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

/** Asks for the three things a terminal needs. */
@Component({
  selector: 'g-new-terminal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst, VisitedFolders],
  template: `
    <form aria-labelledby="new" (submit)="$event.preventDefault(); start(name.value)" (keydown)="walk($event)">
      <h2 id="new">New terminal</h2>
      <label for="name">Name</label>
      <input id="name" name="name" #name gFocusFirst autocomplete="off" maxlength="60" placeholder="Empty: the agent names it, or the folder">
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
        <input id="folder" name="folder" #folder autocomplete="off" spellcheck="false" [value]="place()" (input)="write(folder.value)">
        <button type="button" (click)="browse(folder)">Browse…</button>
      </div>
      @if (found().length > 0) { <g-visited-folders [folders]="found()" [picked]="visited()" [sought]="sought()" (choose)="place.set($event)" (begin)="start(name.value)" /> }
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
  protected readonly refused = signal<string | null>(null);
  /** Asked for, and not answered yet. A folder far away may take its time. */
  protected readonly pending = signal(false);
  protected readonly agents = computed(() => this.desk.letter()?.agents ?? []);
  protected readonly picked = computed(() => {
    const here = this.agents().filter(({ found }) => found);
    return (here.find(({ kind }) => kind === this.wanted()) ?? here[0])?.kind ?? null;
  });
  /** Whoever wants another terminal mostly wants it beside the one in front and with the same agent. Taken once: the agent there may move, and the person is writing here. */
  protected readonly wanted = signal(this.desk.chosen()?.agent ?? null);
  protected readonly place = signal(this.desk.chosen()?.folder ?? this.desk.letter()?.folder ?? '');
  /** What the person has written there to find a folder by. */
  protected readonly sought = signal('');
  protected readonly found = computed(() => (this.desk.letter()?.visited ?? []).filter(({ folder }) => folder.toLowerCase().includes(this.sought().toLowerCase())));
  /** The one of them where the terminal starts: its path is written there, or it is the first that fits a part of a name. */
  protected readonly visited = computed<VisitedView | null>(() => {
    const written = asCopied(this.place());
    const fits = this.sought() !== '' && this.sought() === written && !FROM_THE_BEGINNING.test(written);
    return this.found().find(({ folder }) => samePath(folder, written)) ?? (fits ? this.found()[0] ?? null : null);
  });

  private _gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this._gone = true;
      this.desk.stopBrowsing();
    });
  }

  protected write(text: string): void {
    this.place.set(text);
    this.sought.set(asCopied(text));
  }

  /** The arrows go through the folders while the name is written. The choice of the agent has arrows of its own. */
  protected walk(event: KeyboardEvent): void {
    const step = STEPS[event.key];
    if (step === undefined || event.altKey || event.ctrlKey || event.shiftKey || !(event.target instanceof HTMLInputElement) || event.target.type === 'radio') return;
    event.preventDefault();
    const [all, visited] = [this.found(), this.visited()];
    const next = visited === null ? all.at(step > 0 ? 0 : -1) : all[all.indexOf(visited) + step];
    if (next !== undefined) this.place.set(next.folder);
  }

  /** Pressed again it opens anew: the program closes the window of the first time, and that brings back nothing. */
  protected async browse(field: HTMLInputElement): Promise<void> {
    this.refused.set(null);
    const { folder, refused } = await this.desk.browse(asCopied(this.place()));
    if (this._gone) return;
    this.refused.set(refused);
    if (folder === null) return;
    this.sought.set('');
    this.place.set(folder);
    field.focus();
  }

  protected async start(name: string): Promise<void> {
    const agent = this.picked();
    if (agent === null || this.pending()) return;
    this.refused.set(null);
    this.pending.set(true);
    const { refused, opened } = await this.desk.ask({ kind: 'open', name, agent, folder: this.visited()?.folder ?? asCopied(this.place()) });
    // The person has gone on to something else, or the first terminal has taken the place of this form.
    if (this._gone) return;
    this.pending.set(false);
    this.refused.set(refused);
    if (refused !== null) return;
    if (opened !== null) this.desk.choose(opened);
    this.done.emit();
  }
}
