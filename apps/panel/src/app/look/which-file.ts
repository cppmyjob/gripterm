import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, Injectable, afterNextRender, inject, input, signal } from '@angular/core';
import { lastPart } from '@gripterm/core';
import { givesTheKeyboardBack } from './gives-back';

/** Nobody reads more of them, and there is a search by name for that. */
const MOST_SHOWN = 50;

/** Somebody has pressed words that may mean several files, or none. */
interface Asked {
  /** As they were written. */
  readonly words: string;
  readonly files: readonly string[];
  /** Where the mouse was. */
  readonly x: number;
  readonly y: number;
  readonly choose: (file: string) => void;
}

/** Opens the file that is meant. When there are several the person says which, and when there is none they hear it. */
@Injectable()
export class WhichFile {
  public readonly asked = signal<Asked | null>(null);

  public ask(asked: Asked): void {
    const [only, ...more] = asked.files;
    if (only !== undefined && more.length === 0) asked.choose(only);
    else this.asked.set(asked);
  }
}

/** A small list beside the mouse. It takes the keyboard while it is there, and gives it back. */
@Component({
  selector: 'g-which-file',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (which.asked(); as asked) {
      <section role="dialog" [attr.aria-label]="asked.words" [style.left.px]="asked.x / scale()" [style.top.px]="asked.y / scale()">
        @if (asked.files.length === 0) {
          <p role="alert">There is no file “{{ asked.words }}” here.</p>
          <button type="button" (click)="which.asked.set(null)">Close</button>
        } @else {
          <p>Which “{{ asked.words }}”?</p>
          @for (file of asked.files.slice(0, most); track file) { <button type="button" [title]="file" (click)="choose(file)"><strong>{{ name(file) }}</strong> <span>{{ folder(file) }}</span></button> }
          @if (asked.files.length > most) { <p>and {{ asked.files.length - most }} more: look for it in All files</p> }
        }
      </section>
    }
  `,
  styles: `
    section { position: fixed; z-index: 3; display: grid; max-width: 560px; max-height: 50vh; overflow-y: auto; padding: 6px; border: 1px solid var(--bar); border-radius: 8px; background: var(--side); box-shadow: 0 8px 24px var(--shade); }
    p { margin: 0; padding: 4px 8px 6px; color: var(--dim); }
    [role=alert] { color: var(--ink); }
    button { overflow: hidden; background: none; font-weight: 400; text-align: left; text-overflow: ellipsis; white-space: nowrap; }
    button span { color: var(--dim); }
  `,
  host: { '(keydown.escape)': 'leave($event)' },
})
export class WhichFileList {
  /** How large everything is but the terminals. The mouse does not know of that. */
  public readonly scale = input(1);

  protected readonly which = inject(WhichFile);
  protected readonly most = MOST_SHOWN;

  constructor() {
    const document = inject(DOCUMENT);
    givesTheKeyboardBack();
    afterNextRender(() => { document.querySelector<HTMLElement>('g-which-file button')?.focus(); });
    const away = (event: Event): void => { if (!(event.target instanceof Element) || event.target.closest('g-which-file') === null) this.which.asked.set(null); };
    document.addEventListener('pointerdown', away, { capture: true });
    inject(DestroyRef).onDestroy(() => { document.removeEventListener('pointerdown', away, { capture: true }); });
  }

  protected name(file: string): string {
    return lastPart(file);
  }

  protected folder(file: string): string {
    return file.slice(0, -lastPart(file).length - 1);
  }

  protected choose(file: string): void {
    const asked = this.which.asked();
    this.which.asked.set(null);
    asked?.choose(file);
  }

  protected leave(event: Event): void {
    event.preventDefault();
    event.stopPropagation();
    this.which.asked.set(null);
  }
}
