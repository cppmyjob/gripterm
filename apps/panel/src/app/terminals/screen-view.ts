import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { type Address, keyOf, sameAddress } from '@gripterm/core';
import type { ScreenPart } from '@gripterm/protocol';
import { CONNECTION } from '../connection/connection';
import { Desk } from '../desk/desk';
import { Looks } from '../look/looks';
import { Sizes } from '../settings/sizes';
import { Leads } from './leads';
import { Paper, newTerminal } from './paper';

const NOBODY_LOOKS = '\u001B[O';

const same = (one: Address | null, other: Address | null): boolean => one === other || (one !== null && other !== null && sameAddress(one, other));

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
  /** What the person types is for this terminal, and not for a form or a question. */
  public readonly listens = input.required<boolean>();

  private readonly _connection = inject(CONNECTION);
  private readonly _desk = inject(Desk);
  private readonly _sizes = inject(Sizes);
  private readonly _looks = inject(Looks);
  private readonly _leads = inject(Leads);
  private readonly _place = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly _paper = signal<Paper | null>(null);
  private readonly _chosen = computed(() => this._desk.chosen()?.address ?? null, { equal: same });
  /** Whom the program was asked to show. It follows the choice a moment later, so what is typed does not go by it. */
  private _shown: Address | null = null;
  /** Whose picture is on the paper. For a moment it is still that of the one before. */
  private _drawn: Address | null = null;
  /** How far up somebody has gone in a terminal that is not in front now. */
  private readonly _scrolledUp = new Map<string, number>();

  constructor() {
    this._connection.onLetter((letter) => {
      if (letter.kind === 'screen' && same(letter.terminal, this._shown)) this._draw(letter.terminal, letter.part);
    });
    afterNextRender(() => { this._paper.set(this._open()); });
    inject(DestroyRef).onDestroy(() => { this._paper()?.dispose(); });
    effect(() => {
      const build = this._desk.letter()?.windowsBuild ?? null;
      const paper = this._paper();
      if (paper !== null && build !== null) paper.drawAsWindows(build);
    });
    effect(() => {
      const text = this._sizes.now()?.terminalText;
      if (text !== undefined) this._paper()?.writeIn(text);
    });
    effect(() => { this._paper()?.dress(this._looks.now(), this._looks.letters()); });
    // A program that comes back knows nothing about this page.
    effect(() => {
      if (!this._connection.open()) return;
      this._shown = null;
      untracked(this._paper)?.tellRoom();
      this._show(untracked(this._chosen));
    });
    effect(() => { this._show(this._chosen()); });
    // Whoever is chosen or comes to the front, and whenever a form or something else in the window is done with.
    afterRenderEffect(() => {
      const paper = this._paper();
      this._desk.choices();
      this._desk.returns();
      // The question below it has been reached with the keyboard, and that stays there.
      const isAsked = this._place.ownerDocument.activeElement?.closest('g-writes-on-bar') != null;
      if (this._chosen() !== null && this.listens() && !isAsked) paper?.focus();
    });
  }

  private _open(): Paper {
    return new Paper(this._place, {
      typed: (text) => {
        this._leads.typed(text);
        this._type(untracked(this._chosen), text);
      },
      room: (size) => { this._connection.send({ kind: 'room', size }); },
      whose: () => untracked(this._chosen),
      find: async (words) => await this._leads.find(words),
      over: (pointed) => { void this._leads.point(pointed); },
      pressed: (pointed, at) => { void this._leads.follow(pointed, at); },
    }, newTerminal(this._looks.now(), this._looks.letters()));
  }

  private _show(address: Address | null): void {
    const before = this._shown;
    if (before !== null && same(before, address)) return;
    if (before !== null) {
      this._keepPlace();
      if (untracked(this._paper)?.tellsWhoLooks === true) this._type(before, NOBODY_LOOKS);
      this._connection.send({ kind: 'unwatch', terminal: before });
    }
    this._shown = address;
    if (address !== null) this._connection.send({ kind: 'watch', terminal: address });
  }

  private _type(terminal: Address | null, text: string): void {
    if (terminal !== null) void this._desk.ask({ kind: 'type', terminal, text });
  }

  private _keepPlace(): void {
    const paper = untracked(this._paper);
    if (this._drawn !== null && paper !== null) this._scrolledUp.set(keyOf(this._drawn), paper.scrolledUp);
  }

  private _draw(terminal: Address, part: ScreenPart): void {
    if (part.kind === 'whole') {
      if (same(terminal, this._drawn)) this._keepPlace();
      this._drawn = terminal;
    }
    this._paper()?.draw(part, (chars) => { this._connection.send({ kind: 'seen', terminal, chars }); }, this._scrolledUp.get(keyOf(terminal)));
  }
}
