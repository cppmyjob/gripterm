import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { FocusFirst } from '../look/focus-first';

/** Which terminal this is, and what can be done with it as a whole. */
@Component({
  selector: 'g-terminal-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    @if (naming()) {
      <form (submit)="$event.preventDefault(); finish(title.value)">
        <label for="title">Name</label>
        <input id="title" name="title" #title gFocusFirst autocomplete="off" maxlength="60" [value]="terminal().name" (keydown.escape)="finish(null)" (blur)="finish(title.value)">
        <span><kbd>Enter</kbd> save <kbd>Esc</kbd> leave it</span>
      </form>
    } @else {
      <h1 [title]="terminal().name">{{ terminal().name }}</h1>
      <p>{{ desk.titleOf(terminal().agent) }}</p>
      <p class="folder" [title]="terminal().folder"><bdi>{{ terminal().folder }}</bdi></p>
      <button type="button" class="quiet" (click)="rename.emit()">Rename</button>
      <button type="button" class="quiet" (click)="closing.emit()">Close</button>
    }
  `,
  styles: `
    :host, form { display: flex; align-items: center; gap: 12px; min-width: 0; }
    :host { padding: 0 12px 0 16px; border-bottom: 1px solid var(--field); }
    form { flex: 1; }
    h1 { flex: 0 1 auto; margin: 0; overflow: hidden; font: 600 16px/1.3 var(--text); text-overflow: ellipsis; white-space: nowrap; }
    p { margin: 0; overflow: hidden; color: var(--dim); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
    /* The end of a path says more than its beginning, so the beginning is what is cut. */
    .folder { flex: 1 1 0; direction: rtl; text-align: left; }
    input { width: 320px; }
    form span { color: var(--dim); font-size: 13px; }
  `,
})
export class TerminalHead {
  public readonly terminal = input.required<TerminalView>();
  /** The name is being written. */
  public readonly naming = input.required<boolean>();
  public readonly rename = output();
  public readonly closing = output();
  /** The new name, or null when it stays as it was. */
  public readonly named = output<string | null>();

  protected readonly desk = inject(Desk);

  /** The field may say goodbye once more when it is taken away. */
  protected finish(written: string | null): void {
    if (!this.naming()) return;
    const name = written?.trim() ?? '';
    this.named.emit(name === '' || name === this.terminal().name ? null : name);
  }
}
