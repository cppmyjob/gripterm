import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { lastPart } from '@gripterm/core';
import { Questions } from '../connection/questions';
import { FocusFirst } from '../look/focus-first';
import { Looks } from '../look/looks';
import { carry } from './carried';
import { FileMenu } from './file-menu';
import { FileRow } from './file-row';
import { iconOf } from './icons';
import { MARKS } from './marks';
import { keyOf, marksOf } from './marked';
import { type known, known as ready, matching } from './matching';
import { placeOf } from './places';
import { Sheets } from './sheets';
import { type Branch, Tree } from './tree';
import { FolderWork } from './work';
import { binName, isMain, onAMac } from '../look/this-system';

/** Every file there is: folder by folder as in an editor, or by a part of its name. */
@Component({
  selector: 'g-all-files',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FileRow, FocusFirst],
  template: `
    <div class="find"><input name="find" type="search" #field placeholder="Find a file by its name" aria-label="Find a file by its name" autocomplete="off" spellcheck="false" [value]="wanted()" (focus)="fetch()" (input)="wanted.set(field.value)" (keydown.escape)="forget($event)"></div>
    @if (menu.leaving(); as path) {
      <div class="ask" role="alertdialog" [attr.aria-label]="'Move ' + name(path) + ' to the ' + binName() + '?'" (keydown.escape)="$event.stopPropagation(); menu.leaving.set(null)">
        <p>Move “{{ name(path) }}” to the {{ binName() }}?</p>
        <button type="button" class="main" gFocusFirst (click)="recycle(path)">Move it</button>
        <button type="button" (click)="menu.leaving.set(null)">Keep it</button>
      </div>
    }
    @if (menu.refused() !== null) { <p role="alert">{{ menu.refused() }}</p> }
    @if (wanted().trim() === '') {
      @if (tree.fresh(); as fresh) {
        @if (fresh.come + fresh.gone > 0) { <button type="button" class="fresh" (click)="tree.show()">{{ fresh.come > 0 ? fresh.come + ' new' : fresh.gone + ' gone' }}</button> }
      }
      <ul>
        @for (branch of tree.branches(); track branch.path) {
          <li [style.padding-left.px]="branch.depth * 14" [class.ignored]="branch.isIgnored" [attr.data-mark]="branch.isIgnored ? null : branch.mark" [draggable]="branch.words === null && !branch.isWritten" (dragstart)="carry($event, branch.path)">
            @if (branch.words !== null) {
              <p>{{ branch.words }}</p>
            } @else if (branch.isWritten) {
              <form (submit)="$event.preventDefault(); tree.name(title.value)">
                <input name="name" #title gFocusFirst autocomplete="off" spellcheck="false" aria-label="Name" [value]="branch.name" (keydown.escape)="$event.stopPropagation(); tree.name(null)" (blur)="tree.writing()?.refused === null && tree.name(null)">
                @if (tree.writing()?.refused; as why) { <span role="alert">{{ why }}</span> }
                @if (tree.writing()?.isAsked && branch.name !== '') { <span role="status">Renaming…</span> }
              </form>
            } @else {
              <button type="button" [attr.data-path]="branch.path" [title]="branch.path" [attr.aria-expanded]="branch.isFolder ? branch.isOpen : null" [attr.aria-current]="branch.path === sheets.path()"
                (click)="press(branch)" (dblclick)="!branch.isFolder && sheets.widen(true)" (contextmenu)="ask(branch, $event)" (keydown)="pressed(branch, $event)">
                @if (branch.isFolder) { <span class="sign" aria-hidden="true">›</span> } @else { <span class="icon" aria-hidden="true" [style.color]="looks.onPaper(icon(branch).colour)">{{ icon(branch).sign }}</span> }
                <span class="name">{{ branch.name }}</span>
                @if (sheets.unsaved().includes(branch.path)) { <span title="Not saved yet">●</span> }
                @if (!branch.isIgnored && branch.mark !== null) { <abbr [title]="branch.isFolder ? 'Something in it has changed' : marks[branch.mark].words">{{ branch.isFolder ? '●' : marks[branch.mark].letter }}</abbr> }
              </button>
            }
          </li>
        } @empty {
          <li><p>{{ work.refused() ?? 'Looking…' }}</p></li>
        }
      </ul>
    } @else {
      @for (path of found().found; track path) {
        <g-file-row [path]="path" [where]="where(path)" [mark]="git().get(keyOf(path)) ?? null" [current]="path === sheets.path()" [unsaved]="sheets.unsaved().includes(path)" (choose)="sheets.open(path)" (widen)="sheets.widen(true)" (menu)="menu.ask({ path, isFolder: false, stands: 'list' }, $event)" />
      } @empty {
        <p>{{ names() === null ? 'Looking…' : 'No file has that in its name. Those git leaves out are not looked through.' }}</p>
      }
      @if (found().inAll > found().found.length) { <p>and {{ found().inAll - found().found.length }} more: write more of the name</p> }
    }
  `,
  styles: `
    .find { position: sticky; top: 0; z-index: 1; padding: 8px 12px; background: var(--base); }
    .find input { width: 100%; }
    ul { margin: 0; padding: 0 0 8px; list-style: none; }
    p { margin: 0; padding: 4px 14px; color: var(--dim); }
    p[role=alert], .ask p { color: var(--ink); }
    .ask { display: flex; align-items: center; gap: 8px; margin: 0 12px 8px; padding: 6px 8px; border-radius: 6px; background: var(--field); }
    .ask p { flex: 1; padding: 0; }
    li button { display: flex; align-items: center; gap: 6px; width: 100%; min-height: 24px; padding: 1px 12px 1px 8px; border-radius: 0; background: none; color: inherit; font-weight: 400; text-align: left; }
    li button:hover { background: var(--field); }
    li button[aria-current=true] { background: var(--pick); }
    .sign { flex: none; width: 16px; color: var(--dim); font-size: 15px; line-height: 16px; text-align: center; }
    [aria-expanded=true] .sign { transform: rotate(90deg); }
    .name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    abbr { flex: none; margin-left: auto; font: 600 12px var(--mono); text-decoration: none; }
    [aria-expanded] abbr { font-size: 9px; opacity: 0.7; }
    form { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 0 12px 0 28px; }
    form input { flex: 1; height: 24px; min-width: 120px; padding: 0 6px; }
    form span { flex: 1 0 100%; }
    .ignored { color: var(--git-ignored); }
    [data-mark=new], [data-mark=moved] { color: var(--git-new); }
    [data-mark=added] { color: var(--git-added); }
    [data-mark=changed] { color: var(--git-changed); }
    [data-mark=clash] { color: var(--git-clash); }
  `,
  host: { '(pointermove)': 'tree.pointed.set(true)', '(pointerleave)': 'tree.pointed.set(false)' },
})
export class AllFiles {
  protected readonly sheets = inject(Sheets);
  protected readonly tree = inject(Tree);
  protected readonly menu = inject(FileMenu);
  protected readonly looks = inject(Looks);
  protected readonly binName = binName;
  protected readonly work = inject(FolderWork);
  protected readonly marks = MARKS;
  protected readonly keyOf = keyOf;
  protected readonly carry = carry;
  protected readonly wanted = signal('');
  /** Null until the program has told them. They are of some folders, and those of another terminal are others. */
  protected readonly names = computed(() => { const { of, all } = this._told(); return of === this._folders() ? all : null; });
  protected readonly found = computed(() => matching(this.names() ?? [], this.wanted()));
  protected readonly git = computed(() => marksOf(this.work.folders()));

  private readonly _questions = inject(Questions);
  private readonly _folders = computed(() => this.work.places().map(({ path }) => path).join('\n'));
  private readonly _told = signal<{ readonly of: string; readonly all: ReturnType<typeof known> }>({ of: '', all: [] });

  constructor() {
    effect(() => { if (this._folders() !== '' && this.wanted() !== '' && this.names() === null) untracked(() => { void this.fetch(); }); });
    // Git was asked again, or the agent has named something: there may be files that were not there before.
    effect(() => { if (this.work.now() !== null) untracked(() => { void this.tree.refresh(); }); });
  }

  protected name(path: string): string {
    return lastPart(path);
  }

  /** The first Escape is for the words, and only the next one leads out of here. */
  protected forget(event: Event): void {
    if (this.wanted() === '') return;
    event.preventDefault();
    event.stopPropagation();
    this.wanted.set('');
  }

  protected icon({ name }: Branch): ReturnType<typeof iconOf> {
    return iconOf(name);
  }

  protected where(path: string): string {
    return placeOf(path, this.work.folders());
  }

  protected press({ path, isFolder }: Branch): void {
    if (isFolder) this.tree.turn(path);
    else this.sheets.open(path);
  }

  protected ask({ path, isFolder, isRoot }: Branch, event: KeyboardEvent | MouseEvent): void {
    this.menu.ask({ path, isFolder, stands: isRoot ? 'root' : 'tree' }, event);
  }

  protected pressed(branch: Branch, event: KeyboardEvent): void {
    const { path, isFolder, isOpen, isRoot } = branch;
    const does: Readonly<Record<string, () => void>> = {
      // The browser would ask for the menu itself, but its help and its tools are kept away from these keys.
      F10: () => { if (event.shiftKey) this.ask(branch, event); },
      ArrowRight: () => { if (isFolder && !isOpen) this.tree.turn(path); },
      ArrowLeft: () => { if (isOpen) this.tree.turn(path); },
      F2: () => { if (!isRoot) this.tree.write('name', path); },
      Delete: () => { if (!isRoot) this.menu.leaving.set(path); },
    };
    // The key that deletes on a Mac takes back the last letter everywhere else, so there it needs another one with it.
    does[onAMac() && event.key === 'Backspace' && isMain(event) ? 'Delete' : event.key]?.();
  }

  protected async recycle(path: string): Promise<void> {
    this.menu.leaving.set(null);
    this.menu.refused.set(await this.tree.recycle(path));
  }

  /** All names at once, when somebody begins to look. Then every letter they write is answered at once. */
  protected async fetch(): Promise<void> {
    const of = this._folders();
    const { told } = await this._questions.ask({ kind: 'names', folders: of.split('\n') });
    this._told.set({ of, all: ready(told?.folders ?? []) });
  }
}
