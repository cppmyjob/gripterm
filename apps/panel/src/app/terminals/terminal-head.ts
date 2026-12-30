import { ChangeDetectionStrategy, Component, inject, input, linkedSignal, output, untracked } from '@angular/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { FocusFirst } from '../look/focus-first';
import { isFirst } from './presses';

/** Which terminal this is, and what can be done with it as a whole. */
@Component({
  selector: 'g-terminal-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    @if (naming()) {
      <form (submit)="$event.preventDefault(); finish(title.value, true)">
        <input name="title" #title gFocusFirst aria-label="Name" autocomplete="off" maxlength="60" [value]="begun()" (keydown.escape)="finish(null)" (blur)="finish(title.value)">
        <span><kbd>Enter</kbd> save <kbd>Esc</kbd> leave it</span>
      </form>
    } @else {
      <h1><button type="button" [title]="terminal().name + '\n\nPress it to write another name (Alt+E)'" (click)="rename.emit()">{{ terminal().name }}</button></h1>
    }
    <p>{{ desk.agentOf(terminal().agent).title }}</p>
    <p class="folder" [title]="terminal().folder"><bdi>{{ terminal().folder }}</bdi></p>
    @if (desk.canDismiss()) { <button type="button" title="Take this off the list without an answer" (mousedown)="$event.preventDefault()" (click)="dismiss.emit()">Dismiss <kbd>Alt+S</kbd></button> }
    <button type="button" class="quiet" (click)="isFirst($event) && closing.emit()">Close</button>
  `,
  styles: `
    :host, form { display: flex; align-items: center; gap: 12px; min-width: 0; }
    :host { padding: 0 12px 0 16px; border-bottom: 1px solid var(--field); }
    form { flex: 0 1 auto; }
    button { flex: none; }
    h1 { display: flex; flex: 0 1 auto; min-width: 0; margin: 0 -9px; }
    /* The name is written where it stands: the letters do not move when the field comes. */
    h1 button { min-height: 0; padding: 3px 8px; overflow: hidden; background: none; font: 600 16px/1.3 var(--text); text-overflow: ellipsis; white-space: nowrap; cursor: text; }
    h1 button:hover { background: var(--field); }
    p { flex: none; margin: 0; overflow: hidden; color: var(--dim); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
    /* The end of a path says more than its beginning, so the beginning is what is cut. */
    .folder { flex: 1 1 0; direction: rtl; text-align: left; }
    input[name=title] { flex: 0 1 320px; min-width: 100px; margin-left: -11px; font: 600 16px/1.3 var(--text); }
    form span { flex: none; color: var(--dim); font-size: 13px; }
  `,
})
export class TerminalHead {
  public readonly terminal = input.required<TerminalView>();
  /** The name is being written. */
  public readonly naming = input.required<boolean>();
  public readonly rename = output();
  public readonly dismiss = output();
  public readonly closing = output();
  /** The new name, or null when it stays as it was. */
  public readonly named = output<string | null>();

  protected readonly desk = inject(Desk);
  protected readonly isFirst = isFirst;
  /** The name it had when somebody began to write another one. The conversation may get a new one meanwhile, and that must not take the place of what is written. */
  protected readonly begun = linkedSignal<boolean, string>({ source: () => this.naming(), computation: () => untracked(this.terminal).name });

  /** The field may say goodbye once more when it is taken away. With Enter the name that stands there is a word of the person too: from then on nobody makes up another one. */
  protected finish(written: string | null, isSaid = false): void {
    if (!this.naming()) return;
    const name = written?.trim() ?? '';
    this.named.emit(name === '' || (name === this.begun() && !isSaid) ? null : name);
  }
}
