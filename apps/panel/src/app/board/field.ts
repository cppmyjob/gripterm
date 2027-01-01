import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { FocusFirst } from '../look/focus-first';

/** What a person has written into a field, and where it is said why that cannot be. */
export interface Written {
  readonly words: string;
  readonly says: (why: string | null) => void;
}

/** One line of a workflow that can be written over. It counts when the person leaves it or presses Enter, and when it cannot be so it stays there with the reason below it. Escape brings back what was there. */
@Component({
  selector: 'g-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <input #field autocomplete="off" spellcheck="false" [gFocusFirst]="takesKeys()" [value]="value()" [placeholder]="hint()" [maxLength]="most()" [attr.aria-label]="label()" [attr.aria-invalid]="why() === null ? null : true" (input)="begins()" (change)="write(field)" (keydown.enter)="write(field)" (keydown.escape)="back(field)">
    @if (why(); as words) { <p role="alert">{{ words }}</p> }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    input { width: 100%; height: 26px !important; padding: 0 7px !important; border-color: var(--edge) !important; font: var(--of-field, 13px var(--text)) !important; text-overflow: ellipsis; }
    input[aria-invalid] { border-color: var(--ink) !important; }
    p { margin: 3px 0 2px; padding: 4px 8px; border-left: 3px solid var(--ink); background: var(--field); font-size: 12.5px; font-weight: 400; user-select: text; }
  `,
})
export class Field {
  public readonly value = input.required<string>();
  public readonly label = input.required<string>();
  public readonly most = input.required<number>();
  public readonly hint = input('');
  /** It has only just come, and the person goes on here. */
  public readonly takesKeys = input(false);
  public readonly written = output<Written>();

  protected readonly why = signal<string | null>(null);
  /** These are on their way, or have been taken. Nobody has written anything since. */
  private _sent: string | null = null;

  /** Enter says it, and then the browser does too, but of the words it has told of before it says nothing. What was refused may be possible now, so the same words go once more when the person says so. */
  protected write(field: HTMLInputElement): void {
    const words = field.value.trim();
    field.value = words;
    if (words === this._sent) return;
    this.why.set(null);
    if (words === this.value()) return;
    this._sent = words;
    this.written.emit({ words, says: (why) => { this.why.set(why); if (why !== null) this._sent = null; } });
  }

  protected begins(): void {
    this.why.set(null);
    this._sent = null;
  }

  protected back(field: HTMLInputElement): void {
    field.value = this.value();
    this.begins();
  }
}
