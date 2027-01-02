import { ChangeDetectionStrategy, Component, computed, effect, inject, output } from '@angular/core';
import { type Address, keyOf, mainsOf, needsThePerson, reasonShown } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { Board } from '../board/board';
import { Desk } from '../desk/desk';
import { Sizes } from '../settings/sizes';
import { IntoSight } from './into-sight';
import { isFirst } from './presses';

/** A workflow above the list, and how it stands with its terminals. */
interface Name {
  /** Its file; null for the terminals in no workflow, and undefined for all there are. */
  readonly of: string | null | undefined;
  readonly title: string;
  /** So many of them have a number. */
  readonly count: number;
  /** What the person has to know of them; null when there is nothing. */
  readonly says: string | null;
  /** They are called there. */
  readonly calls: boolean;
}

/** What is said of somebody the person does not see in the list now: how many wait for them, or else how many have something they have not seen. */
function toldOf(terminals: readonly TerminalView[]): Pick<Name, 'calls' | 'says'> {
  const [waiting, unseen] = [terminals.filter((one) => needsThePerson(one)).length, terminals.filter((one) => reasonShown(one)?.kind === 'unseen').length];
  if (waiting > 0) return { says: `${waiting} ${waiting === 1 ? 'waits' : 'wait'}`, calls: true };
  return { says: unseen === 0 ? null : `${unseen} not seen`, calls: false };
}

/** Above the list: all terminals, or those of one workflow. Nothing of it is there as long as no terminal is in any. */
@Component({
  selector: 'g-names',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IntoSight],
  template: `
    @if (names(); as all) {
      <div class="all" role="group" aria-labelledby="terminals">
        @for (name of all; track name.of) {
          <button type="button" [gIntoSight]="name.of === desk.workflow()" [attr.aria-pressed]="name.of === desk.workflow()" [title]="name.title" (click)="isFirst($event) && pick(name)">
            <span class="title">{{ name.title }}</span>
            @if (name.says; as says) { <span class="says" [class.calls]="name.calls">{{ says }}</span> }
            <span class="count">{{ name.count }}</span>
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; flex: none; max-height: 33%; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--pick) transparent; }
    .all { padding-bottom: 8px; border-bottom: 1px solid var(--field); }
    button { display: flex; align-items: baseline; gap: 10px; width: 100%; padding: 5px 14px 5px 12px; border: 0; border-left: 4px solid transparent; border-radius: 0; background: none; color: var(--ink); text-align: left; }
    button:hover { background: var(--field); }
    button[aria-pressed=true] { border-left-color: var(--ink); background: var(--pick); }
    .title { flex: 1; overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
    .says { flex: none; font-size: 12.5px; }
    .calls { color: var(--calls); font-weight: 600; }
    .count { min-width: 22px; color: var(--dim); font-size: 12px; font-variant-numeric: tabular-nums; text-align: right; }
  `,
})
export class Names {
  /** The one that comes to the front with a name. */
  public readonly choose = output<Address>();
  /** The keyboard was here for a press, and goes back to the terminal. */
  public readonly givesBack = output();

  protected readonly desk = inject(Desk);
  protected readonly isFirst = isFirst;
  /** In the order of the board. A workflow without a terminal has nothing to show here. */
  protected readonly names = computed<readonly Name[] | null>(() => {
    const all = this.desk.terminals();
    const nameOf = (of: Name['of'], title: string): Name => {
      const there = of === undefined ? all : this._in(of);
      return { of, title, count: mainsOf(there).length, ...toldOf(there) };
    };
    const workflows = this._board.lanes().map(({ id, workflow }) => nameOf(id, workflow?.name ?? id)).filter(({ count }) => count > 0);
    return workflows.length === 0 ? null : [nameOf(undefined, 'All'), ...workflows, ...[nameOf(null, 'In no workflow')].filter(({ count }) => count > 0)];
  });

  private readonly _board = inject(Board);
  private readonly _sizes = inject(Sizes);
  /** Who was in front of late, the last one first. */
  private _late: readonly string[] = [];

  constructor() {
    effect(() => {
      const front = this.desk.chosen();
      if (front !== null) this._late = [keyOf(front.address), ...this._late.filter((one) => one !== keyOf(front.address))];
    });
  }

  /** With all of them the one in front stays there. With a workflow it is somebody from that: whoever waits for the person, or else the one they have worked with there the last. */
  protected pick({ of }: Name): void {
    this._sizes.arrangeList({ byWorkflow: of !== undefined });
    const next = of === undefined ? undefined : this._firstIn(of);
    if (next === undefined) this.givesBack.emit();
    else this.choose.emit(next.address);
  }

  private _in(workflow: string | null): readonly TerminalView[] {
    return this.desk.terminals().filter((one) => this.desk.workflowOf(one) === workflow);
  }

  private _firstIn(workflow: string | null): TerminalView | undefined {
    const [there, front] = [this._in(workflow), this.desk.chosen()];
    if (front !== null && there.includes(front) && needsThePerson(front)) return front;
    const last = this._late.map((key) => there.find(({ address }) => keyOf(address) === key)).find((one) => one !== undefined);
    return there.find((one) => needsThePerson(one)) ?? last ?? there[0];
  }
}
