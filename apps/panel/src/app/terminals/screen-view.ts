import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, effect, inject, input, signal, untracked } from '@angular/core';
import { type Address, keyOf, sameAddress } from '@gripterm/core';
import type { ScreenPart } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { Desk } from '../desk/desk';
import { Paper } from './paper';

/**
 * Shows one terminal of a program, the one in front.
 *
 * It is here before there is any terminal: a program has to know how much room
 * there is before it starts one.
 */
@Component({
  selector: 'g-screen-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '',
  styles: ':host { display: block; min-width: 0; min-height: 0; }',
})
export class ScreenView {
  public readonly address = input.required<Address | null>();
  /** What the person types is for this terminal, and not for a form or a question. */
  public readonly listens = input.required<boolean>();

  private readonly _connection = inject(CONNECTION);
  private readonly _desk = inject(Desk);
  private readonly _place = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _paper = signal<Paper | null>(null);
  private _shown: Address | null = null;
  /** Whose picture is on the paper. For a moment it is still that of the one before. */
  private _drawn: Address | null = null;
  /** How far up somebody has gone in a terminal that is not in front now. */
  private readonly _scrolledUp = new Map<string, number>();

  constructor() {
    this._connection.onLetter((letter) => {
      if (letter.kind === 'screen' && this._shown !== null && sameAddress(letter.terminal, this._shown)) this._draw(letter.terminal, letter.part);
    });
    afterNextRender(() => { this._paper.set(this._open()); });
    inject(DestroyRef).onDestroy(() => { this._paper()?.dispose(); });
    effect(() => {
      const build = this._desk.letter()?.windowsBuild ?? null;
      const paper = this._paper();
      if (paper !== null && build !== null) paper.drawAsWindows(build);
    });
    // A program that comes back knows nothing about this page.
    effect(() => {
      if (!this._connection.open()) return;
      this._shown = null;
      untracked(this._paper)?.tellRoom();
      this._show(untracked(this.address));
    });
    effect(() => { this._show(this.address()); });
    // Whoever comes to the front, and whenever a form is done with.
    afterRenderEffect(() => {
      this._paper();
      if (this.address() !== null && this.listens()) this.focus();
    });
  }

  public focus(): void {
    this._paper()?.focus();
  }

  private _open(): Paper {
    return new Paper(this._place, {
      typed: (text) => { if (this._shown !== null) void this._desk.ask({ kind: 'type', terminal: this._shown, text }); },
      room: (size) => { this._connection.send({ kind: 'room', size }); },
    });
  }

  private _show(address: Address | null): void {
    const before = this._shown;
    if (before !== null && address !== null && sameAddress(before, address)) return;
    if (before !== null) {
      this._keepPlace();
      untracked(this._paper)?.lookAway();
      this._connection.send({ kind: 'unwatch', terminal: before });
    }
    this._shown = address;
    if (address !== null) this._connection.send({ kind: 'watch', terminal: address });
  }

  private _keepPlace(): void {
    const paper = untracked(this._paper);
    if (this._drawn !== null && paper !== null) this._scrolledUp.set(keyOf(this._drawn), paper.scrolledUp);
  }

  private _draw(terminal: Address, part: ScreenPart): void {
    if (part.kind === 'whole') {
      if (this._drawn !== null && sameAddress(this._drawn, terminal)) this._keepPlace();
      this._drawn = terminal;
    }
    this._paper()?.draw(part, (chars) => { this._connection.send({ kind: 'seen', terminal, chars }); }, this._scrolledUp.get(keyOf(terminal)));
  }
}
