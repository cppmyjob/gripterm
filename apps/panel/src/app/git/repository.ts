import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { ChangedFile, History, ServerBranch, WorkFolder } from '@gripterm/protocol';
import { FileMenu } from '../files/file-menu';
import { FileRow } from '../files/file-row';
import { placeOf } from '../files/places';
import { Sheets } from '../files/sheets';
import { FolderWork } from '../files/work';
import { howLong } from '../terminals/words';
import { CommitRow } from './commit-row';
import { OpenCommits } from './open-commits';
import { RepositoryBar } from './repository-bar';

/** So many lines of a group are seen before somebody asks for the rest. What is not sent is always seen. */
const FEW = 10;

/** What is to be said besides when a server does not have the branch, or nobody knows where it stands there. */
const besides = ({ isThere, head }: ServerBranch): string => (isThere === false ? ', which is new there' : head === undefined ? ', as far as this copy knows' : '');

const agoIn = (ms: number): string => { const words = howLong(ms); return words === 'now' ? 'just now' : `${words} ago`; };
const nameOn = ({ branch }: History, { server }: ServerBranch): string => `${server}/${branch}`;

/** One repository: what is not committed, what is not sent, and what lies on the server. */
@Component({
  selector: 'g-repository',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CommitRow, FileRow, RepositoryBar],
  template: `
    <g-repository-bar [folder]="folder()" />
    @if (folder().trouble !== null) { <p role="status">{{ folder().trouble }}</p> }
    @if (folder().keeper === 'git') {
      @if (folder().changedInAll > 0) {
        <h4>Not committed <span>{{ folder().changedInAll }}</span></h4>
        @for (file of files(); track file.path) {
          <g-file-row [path]="file.path" [where]="where(file)" [mark]="file.mark" [current]="file.path === sheets.path()" [unsaved]="sheets.unsaved().includes(file.path)"
            (choose)="choose(file)" (widen)="sheets.widen(true)" (menu)="menu.ask({ path: file.path, isFolder: false, stands: 'list' }, $event)" />
        }
        @if (folder().changed.length > few && !allFiles()) { <button type="button" class="quiet" (click)="allFiles.set(true)">Show all {{ folder().changed.length }}</button> }
        @if (allFiles() && folder().changedInAll > folder().changed.length) { <p>and {{ folder().changedInAll - folder().changed.length }} more</p> }
      } @else if (folder().history !== null) {
        <p>Everything is committed.</p>
      }
      @if (folder().history; as history) {
        @if (history.unsent.inAll + history.elsewhere > 0) {
          <h4>{{ unsentWords(history) }} <span>{{ history.unsent.inAll }}</span></h4>
          @for (commit of history.unsent.commits; track commit.id) { <g-commit [folder]="folder().path" [commit]="commit" [at]="at()" [lies]="hasServer(history) ? 'here' : 'both'" /> }
          @if (history.unsent.inAll > history.unsent.commits.length) { <p>and {{ history.unsent.inAll - history.unsent.commits.length }} older ones</p> }
          @if (history.elsewhere > 0) { <p>and {{ history.elsewhere }} more that a server has already, in another branch or on another server</p> }
        } @else if (sent(history); as words) {
          <p>{{ words }}</p>
        }
        @if (whyNot(history); as why) { <p>{{ why }}</p> }
        @if (history.coming.inAll + history.sent.length > 0) {
          <h4>On the server <small>{{ said(history) }}</small></h4>
          @for (commit of history.coming.commits; track commit.id) { <g-commit [folder]="folder().path" [commit]="commit" [at]="at()" lies="there" /> }
          @if (history.coming.inAll > history.coming.commits.length) { <p>and {{ history.coming.inAll - history.coming.commits.length }} more that are not here yet</p> }
          @for (commit of allSent() ? history.sent : history.sent.slice(0, few); track commit.id) { <g-commit [folder]="folder().path" [commit]="commit" [at]="at()" lies="both" /> }
          @if (history.sent.length > few && !allSent()) { <button type="button" class="quiet" (click)="allSent.set(true)">Show {{ history.sent.length - few }} more</button> }
        }
      } @else if (folder().trouble === null) {
        <p>Looking…</p>
      }
    }
  `,
  styles: `
    :host { display: block; padding-bottom: 14px; }
    :host + :host { border-top: 1px solid var(--field); }
    h4 { margin: 0; padding: 8px 12px 2px; color: var(--dim); font: 600 12.5px/1.3 var(--text); }
    h4 span { margin-left: 4px; }
    small { margin-left: 4px; font-weight: 400; }
    p { margin: 0; padding: 4px 12px; color: var(--dim); overflow-wrap: anywhere; }
    [role=status] { color: var(--ink); user-select: text; }
    .quiet { min-height: 26px; margin-left: 4px; font-weight: 400; }
  `,
})
export class Repository {
  public readonly folder = input.required<WorkFolder>();
  /** When it was heard, by the clock of this page. */
  public readonly at = input.required<number>();

  protected readonly sheets = inject(Sheets);
  protected readonly menu = inject(FileMenu);
  protected readonly few = FEW;
  protected readonly allFiles = signal(false);
  protected readonly allSent = signal(false);
  protected readonly files = computed(() => (this.allFiles() ? this.folder().changed : this.folder().changed.slice(0, FEW)));

  private readonly _work = inject(FolderWork);
  private readonly _open = inject(OpenCommits);

  protected where({ path }: ChangedFile): string {
    return placeOf(path, [this.folder()]);
  }

  protected choose({ path, mark }: ChangedFile): void {
    if (mark === 'gone') this._open.showGone(path);
    else this.sheets.open(path);
  }

  protected hasServer({ servers, push }: History): boolean {
    return servers.length > 0 || push !== null;
  }

  protected unsentWords(history: History): string {
    const { push, servers } = history;
    if (!this.hasServer(history)) return 'Commits';
    if (push === null || !servers.includes(push.server)) return 'On no server';
    return `Not sent to ${nameOn(history, push)}${besides(push)}`;
  }

  protected sent(history: History): string | null {
    return history.push?.head !== undefined ? `Everything is sent to ${nameOn(history, history.push)}.` : null;
  }

  /** Why nothing can be sent, or why nobody knows whether it was. */
  protected whyNot(history: History): string | null {
    const { branch, servers, push } = history;
    if (!this.hasServer(history)) return 'This repository knows no server.';
    if (branch === null || push === null) return 'There is no branch here now, as in the middle of a rebase. So nothing can be sent or fetched.';
    if (!servers.includes(push.server)) return `This branch goes to ${push.server}, which has no name here. Git does not write down what lies there.`;
    if (push.isThere === null) return `This copy follows only some branches of ${push.server}, so git does not write down what of this one lies there.`;
    return push.isThere && push.head === undefined ? `What is sent to ${push.server} goes to another address than the one it is fetched from. Git does not write down what lies there.` : null;
  }

  /** It is only what the servers have said the last time. */
  protected said(history: History): string {
    const { push, pull, servers } = history;
    const sides = [pull, push?.server === pull?.server ? null : push].filter((side) => side !== null && servers.includes(side.server)) as readonly ServerBranch[];
    return sides.map((side) => {
      const name = side.isThere === true ? nameOn(history, side) : side.server;
      return side.saidAgoMs === null ? name : `${name}, as it said ${agoIn(this._work.ago(this.at() - side.saidAgoMs))}`;
    }).join('; ');
  }
}
