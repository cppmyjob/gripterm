import { ChangeDetectionStrategy, Component, computed, input, output, untracked } from '@angular/core';
import type { TerminalView } from '@gripterm/protocol';
import { FocusFirst } from '../look/focus-first';

export type Field = 'name' | 'note';
/** What the person has written about a terminal. Null is what stays as it was. */
export type WrittenDown = Readonly<Record<Field, string | null>>;
const NOTHING: WrittenDown = { name: null, note: null };

/** Where the person writes another name for a terminal, and a note about it. It is made anew each time. */
@Component({
  selector: 'g-writing-down',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <form (submit)="$event.preventDefault(); finish(name.value, note.value, name.matches(':focus'))" (focusout)="leave($event, name.value, note.value)" (keydown.escape)="written.emit(nothing)">
      <input name="title" #name [gFocusFirst]="first() === 'name'" aria-label="Name" autocomplete="off" maxlength="60" [value]="before().name">
      <input name="note" #note [gFocusFirst]="first() === 'note'" aria-label="Note" autocomplete="off" maxlength="40" placeholder="note, for example: waits for Ben" [value]="before().note">
      <input type="submit" hidden>
      <span><kbd>Enter</kbd> save <kbd>Tab</kbd> next field <kbd>Esc</kbd> leave it</span>
    </form>
  `,
  styles: `
    :host, form { display: flex; align-items: center; gap: 12px; min-width: 0; }
    /* The letters of the name do not move when the field comes. */
    [name=title] { flex: 0 1 240px; width: 240px; min-width: 100px; margin-left: -11px; font: 600 16px/1.3 var(--text); }
    [name=note] { flex: 0 1 250px; width: 250px; min-width: 100px; }
    /* Whoever has little room knows these keys, or presses beside the fields. */
    span { flex: 0 100 auto; min-width: 0; overflow: hidden; color: var(--dim); font-size: 13px; white-space: nowrap; }
  `,
})
export class WritingDown {
  public readonly terminal = input.required<TerminalView>();
  /** Where they have begun. */
  public readonly first = input.required<Field>();
  public readonly written = output<WrittenDown>();

  protected readonly nothing = NOTHING;
  /** How it was when they began. The conversation may get a new name meanwhile, and that must not take the place of what is written. */
  protected readonly before = computed(() => { const { name, note } = untracked(this.terminal); return { name, note: note ?? '' }; });

  /** The keyboard goes from one field to the other, or away from both. */
  protected leave({ relatedTarget, currentTarget }: FocusEvent, name: string, note: string): void {
    if (!(relatedTarget instanceof Node && currentTarget instanceof Node && currentTarget.contains(relatedTarget))) this.finish(name, note, false);
  }

  /** When somebody presses Enter in the name, what stands there is their word, also when it is the old one: from then on nobody makes up another one. */
  protected finish(name: string, note: string, isNameSaid: boolean): void {
    const [before, now] = [this.before(), { name: name.trim(), note: note.trim() }];
    this.written.emit({ name: now.name === '' || (now.name === before.name && !isNameSaid) ? null : now.name, note: now.note === before.note ? null : now.note });
  }
}
