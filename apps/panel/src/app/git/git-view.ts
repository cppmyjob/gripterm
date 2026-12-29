import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, linkedSignal, signal } from '@angular/core';
import { keyOf } from '@gripterm/core';
import type { WorkFolder } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { FolderWork } from '../files/work';
import { Errands } from './errands';
import { Repository } from './repository';

interface List {
  readonly terminal: string;
  /** When it was heard, by the clock of this page. */
  readonly at: number;
  readonly folders: readonly WorkFolder[];
}

/** Everything a person has been waiting for is there. */
const isWhole = ({ folders }: List): boolean => folders.length > 0 && folders.every(({ keeper, history, trouble }) => keeper === 'svn' || history !== null || trouble !== null);

/** What a person would miss when it was not there: a branch, a file, a commit in its place. */
function thingsIn({ folders }: List): ReadonlySet<string> {
  return new Set(folders.flatMap(({ path, changed, history }) => [
    `${path} ${history?.branch} ${history?.push?.server} ${history?.push?.isThere} ${history?.pull?.server}`,
    ...changed.map((file) => `${file.mark} ${file.path}`),
    ...(history === null ? [] : [['unsent', history.unsent.commits], ['coming', history.coming.commits], ['sent', history.sent]] as const).flatMap(([where, commits]) => commits.map(({ id }) => `${path} ${where} ${id}`)),
  ]));
}
const missing = (from: ReadonlySet<string>, other: ReadonlySet<string>): number => [...from].filter((thing) => !other.has(thing)).length;

/** The repositories the agent in front works in, with their commits. */
@Component({
  selector: 'g-git',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Repository],
  template: `
    @if (fresh(); as words) { <button type="button" class="fresh" (click)="pointed.set(false)">{{ words }}</button> }
    @for (folder of shown().folders; track folder.path) {
      <g-repository [folder]="folder" [at]="shown().at" />
    } @empty {
      <p>{{ work.refused() ?? (work.now() === null ? 'Looking…' : 'Neither git nor Subversion keeps these folders.') }}</p>
    }
  `,
  styles: 'p { margin: 0; padding: 12px 14px; color: var(--dim); }',
  host: { '(pointermove)': 'pointed.set(true)', '(pointerleave)': 'pointed.set(false)' },
})
export class GitView {
  protected readonly work = inject(FolderWork);
  /** While the mouse is over it everything stays where it is: a press is meant for what is seen there. */
  protected readonly pointed = signal(false);
  protected readonly shown = linkedSignal<{ readonly now: List; readonly held: boolean; readonly ends: number }, List>({
    source: () => ({ now: this._now(), held: this.pointed(), ends: this._errands.ends() }),
    // What came of a button the person has pressed is seen at once.
    computation: ({ now, held, ends }, before) => (held && before?.source.ends === ends && before.value.terminal === now.terminal && isWhole(before.value) ? before.value : now),
  });
  /** What has come and gone since then. */
  protected readonly fresh = computed(() => {
    const [now, seen] = [thingsIn(this._now()), thingsIn(this.shown())];
    const [come, gone] = [missing(now, seen), missing(seen, now)];
    if (come + gone === 0) return null;
    return come > 0 ? `${come} new` : `${gone} gone`;
  });

  private readonly _desk = inject(Desk);
  private readonly _errands = inject(Errands);
  private readonly _now = computed<List>(() => {
    const terminal = this._desk.chosen();
    return { terminal: terminal === null ? '' : keyOf(terminal.address), at: this.work.since(0), folders: this.work.places().filter(({ keeper }) => keeper !== 'none') };
  });

  constructor() {
    this.work.wantCommits(true);
    inject(DestroyRef).onDestroy(() => { this.work.wantCommits(false); });
  }
}
