import { ChangeDetectionStrategy, Component, DOCUMENT, DestroyRef, Injectable, afterNextRender, computed, inject, input, signal } from '@angular/core';
import { lastPart } from '@gripterm/core';
import { Questions } from '../connection/questions';
import { givesTheKeyboardBack } from '../look/gives-back';
import { HandOver } from '../terminals/hand-over';
import { Tree, folderOf } from './tree';
import { Keys, binName } from '../look/this-system';

/** What the menu is about. */
interface About {
  readonly path: string;
  readonly isFolder: boolean;
  /** In a list of files; in the tree; or it is one of the folders the agent works in, and stays as it is. */
  readonly stands: 'list' | 'root' | 'tree';
}
interface Asked extends About {
  readonly x: number;
  readonly y: number;
}
interface Item {
  readonly words: string;
  readonly key?: string;
  readonly act: () => void;
}

/** What can be done with a file or a folder besides opening it. */
@Injectable()
export class FileMenu {
  public readonly asked = signal<Asked | null>(null);
  /** The person is asked whether this is to go to the Recycle Bin. */
  public readonly leaving = signal<string | null>(null);
  /** Why the last deed was not done. */
  public readonly refused = signal<string | null>(null);

  private readonly _questions = inject(Questions);
  private readonly _document = inject(DOCUMENT);

  /** Beside the mouse; from the keyboard, beside the line it is about. */
  public ask(about: About, event: KeyboardEvent | MouseEvent): void {
    const { left, bottom } = (event.target as Element).getBoundingClientRect();
    const isOfTheMouse = 'clientX' in event && event.clientX + event.clientY > 0;
    this.refused.set(null);
    this.asked.set({ ...about, x: isOfTheMouse ? event.clientX : left, y: isOfTheMouse ? event.clientY : bottom });
  }

  public copy(path: string): void {
    void this._document.defaultView?.navigator.clipboard.writeText(path);
  }

  public async elsewhere(what: 'editor' | 'folder', path: string): Promise<void> {
    const { refused } = await this._questions.ask({ kind: 'elsewhere', what, path, line: null });
    this.refused.set(refused);
  }
}

/** The menu itself. It takes the keyboard while it is there, and gives it back. */
@Component({
  selector: 'g-file-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Keys],
  template: `
    @if (menu.asked(); as asked) {
      <div role="menu" [attr.aria-label]="name(asked.path)" [style.left.px]="asked.x / scale()" [style.top.px]="asked.y / scale()">
        @for (item of items(); track item.words) { <button type="button" role="menuitem" (click)="choose(item)">{{ item.words }} @if (item.key) { <kbd>{{ item.key | keys }}</kbd> }</button> }
      </div>
    }
  `,
  styles: `
    div { position: fixed; z-index: 3; display: grid; min-width: 220px; padding: 5px; border: 1px solid var(--bar); border-radius: 8px; background: var(--side); box-shadow: 0 8px 24px var(--shade); }
    button { display: flex; justify-content: space-between; align-items: center; gap: 24px; min-height: 28px; padding: 0 10px; background: none; font-weight: 400; }
    button:hover, button:focus-visible { background: var(--pick); outline: 0; }
  `,
  host: { '(keydown)': 'pressed($event)' },
})
export class FileMenuList {
  /** How large everything is but the terminals. The mouse does not know of that. */
  public readonly scale = input(1);

  protected readonly menu = inject(FileMenu);
  protected readonly items = computed<readonly Item[]>(() => {
    const { path, isFolder, stands } = this.menu.asked() ?? { path: '', isFolder: false, stands: 'list' };
    const folder = isFolder ? path : folderOf(path);
    return [
      ...(stands === 'list' ? [] : [
        { words: 'New file', act: (): void => { this._tree.write('file', folder); } },
        { words: 'New folder', act: (): void => { this._tree.write('folder', folder); } },
      ]),
      ...(stands === 'tree' ? [
        { words: 'Rename', key: 'F2', act: (): void => { this._tree.write('name', path); } },
        { words: `Move to the ${binName()}`, key: 'Delete', act: (): void => { this.menu.leaving.set(path); } },
      ] : []),
      { words: 'Put the path into the terminal', key: 'Alt+I', act: () => { void this._handOver.give(path); } },
      ...(isFolder ? [] : [{ words: 'New terminal with this file', act: (): void => { this._handOver.toANewOne(path); } }]),
      { words: 'Copy the path', act: () => { this.menu.copy(path); } },
      ...(isFolder ? [] : [{ words: 'Open in the editor', act: (): void => { void this.menu.elsewhere('editor', path); } }]),
      { words: 'Show in its folder', act: () => { void this.menu.elsewhere('folder', path); } },
    ];
  });

  private readonly _tree = inject(Tree);
  private readonly _handOver = inject(HandOver);
  private readonly _document = inject(DOCUMENT);

  constructor() {
    givesTheKeyboardBack();
    afterNextRender(() => { this._lines()[0]?.focus(); });
    const away = (event: Event): void => { if (!(event.target instanceof Element) || event.target.closest('g-file-menu') === null) this.menu.asked.set(null); };
    this._document.addEventListener('pointerdown', away, { capture: true });
    inject(DestroyRef).onDestroy(() => { this._document.removeEventListener('pointerdown', away, { capture: true }); });
  }

  protected name(path: string): string {
    return lastPart(path);
  }

  protected choose({ act }: Item): void {
    this.menu.asked.set(null);
    act();
  }

  protected pressed(event: KeyboardEvent): void {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step === undefined && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (step === undefined) { this.menu.asked.set(null); return; }
    const lines = this._lines();
    lines.at((lines.indexOf(this._document.activeElement as HTMLElement) + step) % lines.length)?.focus();
  }

  private _lines(): readonly HTMLElement[] {
    return [...this._document.querySelectorAll<HTMLElement>('g-file-menu button')];
  }
}
