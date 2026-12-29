import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { lastPart } from '@gripterm/core';
import type { Errand, ServerBranch, WorkFolder } from '@gripterm/protocol';
import { Errands, NAMES, isUnderWay } from './errands';

const SILENT = 'Nothing was heard for a while. It may wait for the server, or for you in another window.';

/** What a repository is called, which branch is there, what can be done with its servers, and how that goes. */
@Component({
  selector: 'g-repository-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header>
      <h3 [title]="folder().path">{{ name() }}</h3>
      @if (folder().keeper === 'svn') { <span>Subversion</span> } @else if (history(); as history) { <span class="branch">{{ history.branch ?? 'no branch' }}</span> }
      <div class="buttons">
        @if (pull() !== null || push() !== null) { <button type="button" [disabled]="busy()" (click)="errands.begin(folder(), 'check')">Check now</button> }
        @if (pull(); as pull) {
          @if (pull.isThere !== false) { <button type="button" [class.main]="coming() > 0" [disabled]="busy()" (click)="errands.begin(folder(), 'pull')">Pull {{ coming() > 0 ? coming() : '' }}</button> }
          @if (several()) {
            <select name="pull" #from aria-label="Where Pull comes from" [disabled]="busy()" (change)="errands.choose(folder(), 'pull', from.value)">
              @for (server of history()?.servers; track server) { <option [value]="server" [selected]="server === pull.server">{{ server }}</option> }
            </select>
          }
        }
        @if (pushWords(); as words) { <button type="button" class="main" [disabled]="busy()" (click)="errands.begin(folder(), 'push')">{{ words }}</button> }
        @if (push(); as push) {
          @if (several()) {
            <select name="push" #to aria-label="Where Push goes" [disabled]="busy()" (change)="errands.choose(folder(), 'push', to.value)">
              @for (server of history()?.servers; track server) { <option [value]="server" [selected]="server === push.server">{{ server }}</option> }
            </select>
          }
        }
        @if (folder().tool !== null) { <button type="button" class="quiet" (click)="errands.openTool(folder().path)">{{ folder().tool }}</button> }
      </div>
    </header>
    @if (errands.refused().get(folder().path); as why) { <p role="alert">{{ why }}</p> }
    @if (errand(); as errand) {
      <div class="errand" [attr.role]="errand.state === 'failed' || errand.state === 'asks' ? 'alert' : 'status'">
        <p>{{ says(errand) }}</p>
        @if (errand.state === 'asks') {
          <button type="button" class="main" (click)="errands.goOn(folder().path)">Pull all the same</button>
          <button type="button" (click)="errands.cancel(folder().path)">Not now</button>
        } @else if (busy()) {
          <button type="button" (click)="errands.cancel(folder().path)">Cancel</button>
        } @else {
          <button type="button" class="quiet" aria-label="Take these words away" (click)="errands.cancel(folder().path)">✕</button>
        }
      </div>
    }
  `,
  styles: `
    header { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; padding: 8px 12px 2px; }
    h3 { margin: 0; font: 600 14px/1.3 var(--text); }
    span { color: var(--dim); font-size: 12.5px; }
    .branch { font-family: var(--mono); }
    .buttons { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-left: auto; }
    .buttons button { min-height: 26px; padding: 0 10px; font-size: 12.5px; }
    select { height: 26px; border: 1px solid var(--field); border-radius: 4px; background: var(--side); color: var(--ink); font-size: 12px; }
    .errand { display: flex; align-items: flex-start; gap: 8px; margin: 6px 12px 2px; padding: 6px 8px 6px 10px; border-radius: 6px; background: var(--field); }
    .errand p { flex: 1; margin: 3px 0; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
    .errand button { flex: none; min-height: 26px; }
    .errand button:not(.main) { background: var(--side); }
    [role=alert]:not(.errand) { margin: 4px 12px; user-select: text; }
  `,
})
export class RepositoryBar {
  public readonly folder = input.required<WorkFolder>();

  protected readonly errands = inject(Errands);
  protected readonly name = computed(() => lastPart(this.folder().path));
  protected readonly history = computed(() => this.folder().history);
  protected readonly errand = computed(() => this.errands.of(this.folder().path));
  protected readonly busy = computed(() => { const errand = this.errand(); return errand !== null && isUnderWay(errand); });
  protected readonly several = computed(() => (this.history()?.servers.length ?? 0) > 1);
  protected readonly pull = computed(() => this._named(this.history()?.pull));
  /** Nothing is sent before there is a commit. */
  protected readonly push = computed(() => (this.folder().head === null ? null : this._named(this.history()?.push)));
  protected readonly coming = computed(() => this.history()?.coming.inAll ?? 0);
  /** Null when there is nothing to be sent. */
  protected readonly pushWords = computed(() => {
    const [history, push] = [this.history(), this.push()];
    if (history === null || push === null) return null;
    const count = [history.unsent.inAll, history.elsewhere].filter((many, place) => many > 0 || (place === 0 && history.elsewhere > 0)).join(' + ');
    if (count === '' && push.isThere !== false) return null;
    return `Push ${count === '' ? '' : `${count} `}to ${push.server}/${history.branch}${push.isThere === false ? ', new' : ''}`;
  });

  protected says({ what, state, words }: Errand): string {
    if (!['runs', 'waits'].includes(state)) return words;
    const now = `${NAMES[what]}: ${words === '' ? 'begins…' : words}`;
    return state === 'waits' ? `${now}\n${SILENT}` : now;
  }

  /** What is linked with an address and not with a server by its name goes on in a terminal. */
  private _named(side: ServerBranch | null | undefined): ServerBranch | null {
    return side !== null && side !== undefined && this.history()?.servers.includes(side.server) === true ? side : null;
  }
}
