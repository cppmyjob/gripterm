import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, effect, inject, input, output, signal, untracked } from '@angular/core';
import { lastPart } from '@gripterm/core';
import type { Editor } from './editor';
import type { Follower } from './leading';
import type { Lines } from './lines';
import type { Placed } from './remarks/remarks';
import type { OnTheScreen } from './remarks/words-in';

/** The text of a file, to be read and written. The editor itself is large and comes when it is wanted for the first time. */
@Component({
  selector: 'g-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
})
export class FileEditor {
  public readonly path = input.required<string>();
  public readonly text = input.required<string>();
  /** Shows what differs from this text. */
  public readonly against = input.required<string | null>();
  public readonly locked = input.required<boolean>();
  /** The person has written it, and it is not saved. */
  public readonly isOwn = input.required<boolean>();
  /** The first line in sight, when it is opened. */
  public readonly top = input(1);
  /** Goes there, whenever somebody has named a line. */
  public readonly goal = input<{ readonly line: number } | null>(null);
  /** It is at that line now. */
  public readonly arrived = output();
  /** Goes where a path in the text leads. */
  public readonly follower = input.required<Follower>();
  /** What the person has noted in it. */
  public readonly remarks = input<readonly Placed[]>([]);
  /** The window has light paper. */
  public readonly isLight = input(false);
  /** They want to see this one. */
  public readonly looked = output<{ readonly id: number; readonly beside: DOMRect }>();
  public readonly written = output<string>();
  /** It is there now and can have the keyboard. */
  public readonly began = output();
  /** The first line in sight is another one now. */
  public readonly moved = output<number>();

  private readonly _place = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _editor = signal<Editor | null>(null);
  private _gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this._gone = true;
      this._editor()?.dispose();
    });
    afterNextRender(() => { void this._begin(); });
    effect(() => {
      const now = { text: this.text(), against: this.against(), locked: this.locked(), isOwn: this.isOwn() };
      this._editor()?.become(now);
    });
    // After the text, in which they lie.
    effect(() => { this._editor()?.note(this.remarks()); });
    effect(() => { this._editor()?.dress(this.isLight()); });
    effect(() => {
      const [goal, editor] = [this.goal(), this._editor()];
      if (goal === null || editor === null) return;
      editor.goTo(goal.line);
      this.arrived.emit();
    });
  }

  public lines(): Lines | null {
    return this._editor()?.lines() ?? null;
  }

  public marked(): OnTheScreen | null {
    return this._gone ? null : this._editor()?.marked() ?? null;
  }

  public unmark(): void {
    if (!this._gone) this._editor()?.unmark();
  }

  private async _begin(): Promise<void> {
    const { Editor: Kind } = await import('./editor');
    // The person has gone on to another file while this one was coming.
    if (this._gone) return;
    this._editor.set(new Kind(untracked(() => ({
      place: this._place,
      path: this.path(),
      name: lastPart(this.path()),
      text: this.text(),
      against: this.against(),
      locked: this.locked(),
      isOwn: this.isOwn(),
      top: this.top(),
      follower: this.follower(),
      written: (text: string) => { this.written.emit(text); },
      moved: (top: number) => { if (!this._gone) this.moved.emit(top); },
      remarks: this.remarks(),
      looked: (id: number, beside: DOMRect) => { this.looked.emit({ id, beside }); },
      isLight: this.isLight(),
    }))));
    this.began.emit();
  }
}
