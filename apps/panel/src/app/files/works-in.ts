import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { lastPart } from '@gripterm/core';
import type { WorkFolder } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { FolderWork } from './work';

const REASONS: Readonly<Record<WorkFolder['why'], string>> = { own: 'The terminal was opened here', added: 'You have added it', found: 'The agent has named a file in it', opened: 'You look into it' };

/** The folders the agent in front works in. The person can add one and take away all but the one the terminal was opened in. */
@Component({
  selector: 'g-works-in',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span>Works in</span>
    @for (folder of work.places(); track folder.path) {
      <span class="chip" [title]="folder.path + '\\n' + reasons[folder.why]"><span>{{ name(folder) }}</span>
        @if (folder.why !== 'own') { <button type="button" [attr.aria-label]="'Take ' + name(folder) + ' away'" (click)="have('drop-folder', folder.path)">✕</button> }
      </span>
    }
    <button type="button" class="quiet" (click)="add()">+ Add a folder</button>
    @if (news()[0]; as first) {
      <p class="news" role="status">{{ name(first) }} came by itself: the agent has named {{ first.news || 'a file' }} there.@if (news().length > 1) { So did {{ news().length - 1 }} more. }
        <button type="button" (mousedown)="$event.preventDefault()" (click)="know(first)">OK</button></p>
    }
    @if (refused() !== null) { <p role="alert">{{ refused() }}</p> }
    @for (folder of work.folders(); track folder.path) {
      @if (folder.trouble !== null) { <p role="status">{{ name(folder) }}: {{ folder.trouble }}</p> }
    }
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding: 6px 12px; color: var(--dim); font-size: 12.5px; }
    button { min-height: 24px; padding: 0 8px; font-weight: 400; }
    .chip { display: inline-flex; align-items: center; max-width: 220px; padding: 2px 8px; border-radius: 10px; background: var(--side); color: var(--ink); }
    .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .chip button { min-height: 0; padding: 0 0 0 6px; background: none; color: var(--dim); }
    p { flex: 1 0 100%; margin: 0; color: var(--ink); user-select: text; overflow-wrap: anywhere; }
  `,
})
export class WorksIn {
  protected readonly work = inject(FolderWork);
  protected readonly reasons = REASONS;
  protected readonly refused = signal<string | null>(null);
  /** Those that have come by themselves, and the person has not said yet that they know. The one the agent has named last comes first. */
  protected readonly news = computed(() => this.work.places().filter(({ news }) => news !== undefined));

  private readonly _desk = inject(Desk);

  protected name({ path }: WorkFolder): string {
    return lastPart(path);
  }

  protected async add(): Promise<void> {
    // While the window for folders is open somebody else may come to the front.
    const terminal = this._desk.chosen();
    const { folder, refused } = await this._desk.browse(terminal?.folder ?? '');
    this.refused.set(refused);
    if (folder !== null) await this.have('add-folder', folder, terminal);
  }

  /** The person knows of all of them now. */
  protected async know({ path }: WorkFolder): Promise<void> {
    const terminal = this._desk.chosen();
    if (terminal !== null) await this._desk.ask({ kind: 'seen-folders', terminal: terminal.address });
    this.work.touch(path);
  }

  protected async have(kind: 'add-folder' | 'drop-folder', folder: string, terminal = this._desk.chosen()): Promise<void> {
    const { refused } = terminal === null ? { refused: null } : await this._desk.ask({ kind, terminal: terminal.address, folder });
    this.refused.set(refused);
    this.work.touch(folder);
  }
}
