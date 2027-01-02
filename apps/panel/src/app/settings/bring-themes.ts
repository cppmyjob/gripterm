import { ChangeDetectionStrategy, Component, Injectable, inject, signal } from '@angular/core';
import { type WhenTaken, themeIn } from '@gripterm/core';
import { Questions } from '../connection/questions';
import { FocusFirst } from '../look/focus-first';
import { readBrought } from '../look/read-brought';
import { isFirst } from '../terminals/presses';

const TOO_LARGE = 'This file is too large for a theme.';
/** For one that says nowhere how it is called. */
const NAMELESS = 'My theme';

interface Given {
  readonly called: string;
  readonly text: string;
}
/** One that is not among the themes of the person yet: there is another one of its name, or nobody can read it. */
interface Left extends Given {
  readonly taken: string | null;
  readonly why: string | null;
}

/** Themes that somebody has given to the person, as a text or as files. The last one that comes is in the window at once. */
@Injectable()
export class ThemesFromOthers {
  /** The place for them is open. */
  public readonly isOpen = signal(false);
  /** About these the person has to hear something, or to say it. */
  public readonly left = signal<readonly Left[]>([]);

  private readonly _questions = inject(Questions);

  public async bring(all: readonly Given[]): Promise<void> {
    this.left.set([]);
    for (const one of all) await this._add(one);
    this._end();
  }

  public async open(files: Iterable<File>): Promise<void> {
    this.isOpen.set(true);
    this.left.set([]);
    for (const file of files) {
      const read = await readBrought(file, TOO_LARGE);
      if ('why' in read) this._leave({ called: file.name, text: '', taken: null, why: read.why });
      else await this._add({ called: read.called || NAMELESS, text: read.text });
    }
    this._end();
  }

  /** The person has said what becomes of the other one of that name. */
  public async say(one: Left, when: WhenTaken): Promise<void> {
    this.left.update((all) => all.filter((other) => other !== one));
    await this._add(one, when);
    this._end();
  }

  private async _add({ called, text }: Given, when?: WhenTaken): Promise<void> {
    const { refused, told } = await this._questions.ask({ kind: 'add-theme', text, called, when });
    if (told?.taken !== null) this._leave({ called, text, taken: told?.taken ?? null, why: refused });
  }

  private _leave(one: Left): void {
    this.left.update((all) => [...all, one]);
  }

  private _end(): void {
    if (this.left().length === 0) this.isOpen.set(false);
  }
}

/** Where the person pastes one, or chooses files. They may also let files go anywhere on the themes. */
@Component({
  selector: 'g-bring-themes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <textarea #field rows="3" spellcheck="false" gFocusFirst aria-label="A theme that somebody has given you" placeholder="Paste it here, or drop its file" (input)="take(field)"></textarea>
    @if (why(); as words) { <p role="alert">{{ words }}</p> }
    @for (one of from.left(); track one) {
      <div role="alert">
        @if (one.taken !== null) {
          <p>You have a theme “{{ one.taken }}” already.</p>
          <button type="button" (click)="isFirst($event) && from.say(one, 'replace')">Replace it</button><button type="button" (click)="isFirst($event) && from.say(one, 'beside')">Keep both</button>
        } @else { <p><b>{{ one.called }}</b> {{ one.why }}</p> }
      </div>
    }
    <footer>
      <button type="button" (click)="isFirst($event) && files.click()">Choose files…</button><input #files type="file" multiple hidden accept=".json,application/json,text/plain" aria-label="Files with themes" (change)="open(files)">
      <button type="button" class="quiet" (click)="isFirst($event) && from.isOpen.set(false)">Cancel</button>
    </footer>
  `,
  styles: `
    :host { display: grid; gap: 8px; }
    textarea { width: 100%; padding: 7px 10px; border: 1px solid var(--dim); border-radius: 6px; background: var(--field); color: var(--ink); font: 12.5px/1.45 var(--mono); resize: none; }
    textarea::placeholder { color: var(--dim); font-family: var(--text); font-size: 14px; }
    p { flex: 1; margin: 0; font-size: 13px; overflow-wrap: anywhere; user-select: text; }
    div { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 7px 8px 7px 10px; border-left: 3px solid var(--ink); background: var(--field); }
    div button { background: var(--pick); }
    footer { display: flex; gap: 6px; }
  `,
})
export class BringThemes {
  protected readonly from = inject(ThemesFromOthers);
  protected readonly isFirst = isFirst;
  /** Why nobody can read what stands in the field. */
  protected readonly why = signal<string | null>(null);

  /** As soon as it is a theme it is taken: nobody has to press anything more. */
  protected take(field: HTMLTextAreaElement): void {
    const text = field.value;
    const read = text.trim() === '' ? null : themeIn(text, NAMELESS);
    const wrong = read !== null && 'wrong' in read ? read.wrong : null;
    this.why.set(wrong === null ? null : `${wrong.line === null ? '' : `Line ${wrong.line}: `}${wrong.why}`);
    if (read === null || wrong !== null) return;
    field.value = '';
    void this.from.bring([{ called: NAMELESS, text }]);
  }

  protected open(chooser: HTMLInputElement): void {
    const files = [...chooser.files ?? []];
    // The same one can be chosen again, when somebody has mended it.
    chooser.value = '';
    void this.from.open(files);
  }
}
