import { ChangeDetectionStrategy, Component, ElementRef, inject, input } from '@angular/core';
import { FocusFirst } from '../look/focus-first';
import { Moves, type Unnamed } from './moves';

/** As the core has it. */
const MOST_SIGNS = 48;

/** Whom or what a card waits for, when that is nobody who takes part in the workflow: a release, or another ticket. */
@Component({
  selector: 'g-naming',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <form (submit)="$event.preventDefault(); moves.nameIt(asked(), field.value)">
      <label [attr.for]="'waits-' + asked().card.number">Whom or what does it wait for?</label>
      <input #field gFocusFirst [id]="'waits-' + asked().card.number" autocomplete="off" [maxLength]="most" placeholder="release 2, another ticket…">
      <button type="submit" class="main">Note it</button><button type="button" class="quiet" (click)="moves.leaveUnnamed()">Cancel</button>
    </form>
  `,
  styles: `
    form { display: flex; flex-wrap: wrap; gap: 6px; margin: 3px -4px; padding: 8px; border: 1px solid var(--bar); border-radius: 6px; background: var(--side); cursor: default; }
    label { flex: 1 0 100%; color: var(--idle); font-size: 12.5px; }
    input { flex: 1 0 100%; min-width: 0; height: 28px !important; }
    button { min-height: 26px; }
  `,
  host: { '(keydown.escape)': 'moves.leaveUnnamed()', '(focusout)': 'left($event)' },
})
export class Naming {
  public readonly asked = input.required<Unnamed>();

  protected readonly moves = inject(Moves);
  protected readonly most = MOST_SIGNS;

  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** Whoever goes on with something else has nothing to say here, unless they have begun to. */
  protected left({ relatedTarget }: FocusEvent): void {
    const isEmpty = [...this._host.querySelectorAll('input')].every(({ value }) => value.trim() === '');
    if (isEmpty && relatedTarget instanceof Node && !this._host.contains(relatedTarget)) this.moves.leaveUnnamed();
  }
}
