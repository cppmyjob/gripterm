import { ChangeDetectionStrategy, Component, DOCUMENT, computed, effect, inject, input, signal, untracked } from '@angular/core';
import type { LaneView } from '@gripterm/protocol';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { isFirst } from '../terminals/presses';
import { Flows } from './flows';

/** The name of a field. */
const A_NAME = /("(?:[^"\\]|\\.)*":)/u;
const COPIED_FOR_MS = 2000;

/** The file of a workflow as it is written now: to give it to somebody, to put it into git, or to see what is wrong with it. */
@Component({
  selector: 'g-workflow-file',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header><b>{{ lane().id }}.json</b><button type="button" [disabled]="text() === null" (click)="isFirst($event) && copy()">{{ isCopied() ? 'Copied' : 'Copy' }}</button><button type="button" class="quiet" (click)="isFirst($event) && flows.shown.set(null)">Close</button></header>
    @if (why(); as words) { <p role="alert">{{ words }}</p> } @else {
      <p class="path">{{ path() }}</p>
      <pre tabindex="0" aria-label="What is written there">@for (line of lines(); track $index) {<span [class.bad]="$index + 1 === lane().wrong?.line">@for (part of line; track $index) {@if (part.isName) {<i>{{ part.words }}</i>} @else {{{ part.words }}}}
</span>}</pre>
    }
    <footer>Send it to somebody, or put it into git. “New workflow” reads it again.</footer>
  `,
  styles: `
    :host { display: grid; grid-template-rows: 46px auto minmax(0, 1fr) auto; min-width: 0; min-height: 0; border-left: 1px solid var(--field); background: var(--base); }
    header { display: flex; align-items: center; gap: 8px; padding: 0 8px 0 14px; border-bottom: 1px solid var(--field); }
    b { flex: 1; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    p { margin: 0; padding: 8px 14px 0; color: var(--dim); font-size: 12.5px; overflow-wrap: anywhere; user-select: text; }
    p[role=alert] { color: var(--ink); }
    pre { margin: 0; padding: 10px 0; overflow: auto; font: 12.5px/1.55 var(--mono); user-select: text; scrollbar-width: thin; scrollbar-color: var(--pick) transparent; }
    span { display: block; padding: 0 14px; }
    i { color: var(--work); font-style: normal; }
    .bad { background: var(--bad); }
    footer { grid-row: 4; padding: 8px 14px; border-top: 1px solid var(--field); color: var(--dim); font-size: 12.5px; }
  `,
  host: { role: 'region', '[attr.aria-label]': "'The file ' + lane().id + '.json'" },
})
export class WorkflowFile {
  public readonly lane = input.required<LaneView>();

  protected readonly flows = inject(Flows);
  protected readonly isFirst = isFirst;
  protected readonly text = signal<string | null>(null);
  protected readonly path = signal('');
  protected readonly why = signal<string | null>(null);
  /** For a moment it is said that this is done. */
  protected readonly isCopied = computed(() => this._desk.clock().now - this._copiedAt() < COPIED_FOR_MS);
  /** Each line in its parts: the names of the fields are seen from afar. */
  protected readonly lines = computed(() => (this.text() ?? '').split(/\r?\n/u).map((line) => line.split(A_NAME).map((words, place) => ({ words, isName: place % 2 === 1 }))));

  private readonly _desk = inject(Desk);
  private readonly _copiedAt = signal(-Infinity);
  private readonly _questions = inject(Questions);
  private readonly _document = inject(DOCUMENT);

  constructor() {
    // With every change of the workflow the file is another one.
    effect(() => {
      const { id } = this.lane();
      untracked(() => { void this._read(id); });
    });
  }

  protected copy(): void {
    void this._document.defaultView?.navigator.clipboard.writeText(this.text() ?? '').then(() => { this._copiedAt.set(Date.now()); });
  }

  private async _read(id: string): Promise<void> {
    const { refused, told } = await this._questions.ask({ kind: 'workflow', id });
    if (id !== this.lane().id) return;
    this.why.set(refused);
    this.text.set(told?.text ?? null);
    this.path.set(told?.path ?? '');
  }
}
