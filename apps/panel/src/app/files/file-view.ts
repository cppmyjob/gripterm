import { ChangeDetectionStrategy, Component, afterRenderEffect, computed, inject } from '@angular/core';
import { LETTERS, type LettersName, lastPart, samePath } from '@gripterm/core';
import { Attention } from '../look/attention';
import { Doing } from '../look/doing';
import { Looks } from '../look/looks';
import { WhichFile } from '../look/which-file';
import { HandOver } from '../terminals/hand-over';
import { Leads } from '../terminals/leads';
import { DocumentView, type Place } from './document-view';
import { FileEditor } from './file-editor';
import { FileMenu } from './file-menu';
import type { Follower } from './leading';
import { MARKS } from './marks';
import { placeOf } from './places';
import { Remarks } from './remarks/remarks';
import { type Mode, type Sheet, comparedWith, textOf } from './sheet';
import { Sheets } from './sheets';
import { FolderWork } from './work';
import { Keys, keysOf } from '../look/this-system';

const WORDS: Readonly<Record<Mode, string>> = { read: 'Read', changes: 'Changes', edit: 'Edit' };

/** The file in front: what it is called, how it is shown, the text itself, and what is to be done about what is not saved. */
@Component({
  selector: 'g-file-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DocumentView, FileEditor, Keys],
  template: `
    @if (sheets.sheet(); as sheet) {
      <header (contextmenu)="menu.ask({ path: sheet.path, isFolder: false, stands: 'list' }, $event)">
        @if (sheets.front()?.before; as before) { <button type="button" class="quiet back" [title]="'Back to ' + before.path + ': ' + keysOf('Alt+←')" (click)="back()">←<span> {{ name(before) }}</span></button> }
        <h3 [title]="sheet.path" (dblclick)="sheets.widen(!sheets.wide())">@if (sheet.draft !== null) { <span title="Not saved yet">●</span> } {{ name(sheet) }}</h3>
        <p [title]="sheets.past()?.words ?? sheet.path">{{ sheets.past()?.words ?? where(sheet) }}</p>
        @if (sheets.modes().length > 1 && ready()) {
          <div class="modes" role="group" aria-label="How it is shown">
            @for (mode of sheets.modes(); track mode) { <button type="button" [attr.aria-pressed]="mode === sheets.mode()" (click)="sheets.show(mode)">{{ words[mode] }}</button> }
          </div>
        }
        <button type="button" class="quiet new" aria-label="New terminal" title="A new terminal: the path of this file, with the lines you are in, stands in its first words" (mousedown)="$event.preventDefault()" (click)="handOver.toANewOne(sheet.path, handOver.asPlace(sheet.path))"><span>New terminal</span><span class="sign" aria-hidden="true">&gt;_</span></button>
        <button type="button" class="quiet" aria-label="The whole width" [title]="'The whole width: ' + keysOf('Alt+K')" [disabled]="doing.creating()" [attr.aria-pressed]="sheets.wide()" (click)="sheets.widen(!sheets.wide())">⤢</button>
        <button type="button" class="quiet" aria-label="Close the file" title="Close the file: Esc" (click)="shut()">✕</button>
      </header>
      @if (sheet.picture; as picture) {
        <div class="sheet picture" tabindex="0"><img [src]="'data:' + picture.type + ';base64,' + picture.data" [alt]="name(sheet)"></div>
      } @else if (ready() && sheets.mode() === 'read') {
        @for (one of [sheet.path]; track one) {
          <g-document #document (focusin)="attention.text = document" [path]="one" [text]="text(sheet)" [remarks]="remarks.here()" [begun]="remarks.opened()?.marked ?? null" (looked)="remarks.look($event.id, $event.beside)" [from]="sheets.topOf(one)" [goal]="sheets.goal()" (arrived)="sheets.arrive()" (tick)="sheets.tick(one, $event.line, $event.on)" (open)="go($event)" (moved)="sheets.stay(one, $event)" />
        }
      } @else if (ready()) {
        @for (one of [keyOf(sheet)]; track one) {
          <g-editor #editor (focusin)="attention.text = editor" [path]="one" [text]="text(sheet)" [isLight]="looks.now().isLight" [remarks]="remarks.here()" (looked)="remarks.look($event.id, $event.beside)" [against]="sheets.mode() === 'changes' ? against(sheet) : null" [locked]="locked(sheet)" [isOwn]="sheet.draft !== null" [top]="sheets.topOf(one)" [goal]="sheets.goal()" (arrived)="sheets.arrive()" [follower]="follower" (written)="sheets.write(one, $event)" (began)="attention.arrive()" (moved)="sheets.stay(one, $event)" />
        }
      } @else {
        <p class="say sheet" tabindex="0">{{ sheet.trouble ?? 'Reading…' }}</p>
      }
      @if (ready()) {
        <footer>
          @if (remarks.says(); as noted) { <p class="noted">{{ noted }}</p> }
          @if (sheet.theirs; as theirs) {
            <p role="alert">{{ theirs.file === null ? 'This file is not there any more. What you have written is still here.' : 'Somebody else has written into this file meanwhile. What differs between theirs and yours is shown above.' }}</p>
            @if (theirs.file === null) {
              <button type="button" (click)="sheets.undo(sheet.path); attention.toTheFile()">Undo all</button>
            } @else {
              <button type="button" (click)="sheets.undo(sheet.path); attention.toTheFile()">Take theirs</button>
            }
            <button type="button" class="main" (click)="sheets.keepMine(sheet.path); attention.toTheFile()">Keep mine</button>
          } @else {
            <p [attr.role]="sheet.note === null ? null : 'status'">{{ says(sheet) }}</p>
            @if (sheet.file !== null && sheets.past() === null) {
              <label>{{ sheet.file.guessed ? 'Letters, a guess:' : 'Letters:' }}
                <select name="letters" #letters [disabled]="sheet.draft !== null" [title]="sheet.draft === null ? '' : 'Save what you have written first, or give it up'" (change)="sheets.readIn(sheet.path, asLetters(letters.value))">
                  @for (one of all; track one) { <option [value]="one" [selected]="one === sheet.file.letters.name">{{ one }}</option> }
                </select>
              </label>
            }
            @if (sheet.draft !== null) {
              <button type="button" (click)="sheets.undo(sheet.path); attention.toTheFile()">Undo all</button>
              <button type="button" class="main" (click)="sheets.save(sheet.path); attention.toTheFile()">Save <kbd>{{ 'Ctrl+S' | keys }}</kbd></button>
            }
          }
        </footer>
      } @else if (sheet.trouble !== null && remarks.says() !== null) {
        <footer class="left">
          <p class="noted">{{ remarks.says() }}</p>
          <ul>@for (one of remarks.here(); track one.remark.id) { <li><q>{{ one.remark.quote }}</q> {{ one.remark.words }}</li> }</ul>
          @if (remarks.sends() !== null) { <button type="button" (click)="remarks.drop()">Remove them</button> }
        </footer>
      }
    }
  `,
  styles: `
    /* A long name is cut and does not make the column wider. */
    :host { display: grid; grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr); min-width: 0; min-height: 0; container-type: inline-size; }
    header { display: flex; align-items: baseline; gap: 8px; padding: 6px 8px 6px 14px; background: var(--side); }
    h3 { flex: 0 1 auto; min-width: 60px; margin: 0; overflow: hidden; font: 600 14px/1.3 var(--text); text-overflow: ellipsis; white-space: nowrap; }
    header p { flex: 1; margin: 0; overflow: hidden; color: var(--dim); font-size: 12.5px; text-overflow: ellipsis; white-space: nowrap; }
    header button { flex: none; }
    header .back { flex: 0 1 auto; max-width: 30%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sign { display: none; font: 600 13px/1 var(--mono); }
    /* The name of the file is worth more than words on a button. */
    @container (max-width: 560px) { .new span { display: none; } .new .sign { display: inline; } }
    /* How it is shown has a row of its own then, and nothing is beside the window. */
    @container (max-width: 420px) {
      header { flex-wrap: wrap; gap: 4px; padding-inline: 8px; }
      header p { display: none; }
      h3 { flex: 1 1 0; }
      header .quiet { padding: 0 8px; }
      .back span { display: none; }
      .modes { order: 1; }
    }
    .modes { display: flex; flex: none; border: 1px solid var(--field); border-radius: 6px; overflow: hidden; }
    .modes button { border: 0; border-radius: 0; background: none; color: var(--dim); }
    .modes button[aria-pressed=true] { background: var(--pick); color: var(--ink); }
    .say { margin: 0; padding: 14px; color: var(--dim); }
    .picture { min-height: 0; padding: 14px; overflow: auto; }
    .picture img { display: block; max-width: 100%; }
    footer { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 40px; padding: 5px 10px 5px 14px; background: var(--side); }
    footer p { flex: 1 1 200px; margin: 0; color: var(--dim); }
    footer [role=alert], footer [role=status] { color: var(--ink); }
    footer .noted { flex: none; }
    .left { max-height: calc(40vh / var(--rest)); overflow-y: auto; }
    .left ul { flex: 1 0 100%; margin: 0; padding-left: 20px; overflow-wrap: anywhere; user-select: text; }
    q { color: var(--dim); }
    label, select { color: var(--dim); font-size: 12px; }
    select { height: 24px; border: 1px solid var(--edge); border-radius: 4px; background: var(--side); }
  `,
  host: { '(keydown.escape)': 'leave($event)', '(keydown.alt.arrowLeft)': 'step($event)', '(keydown.control.meta.arrowLeft)': 'step($event)' },
})
export class FileView {
  protected readonly sheets = inject(Sheets);
  protected readonly looks = inject(Looks);
  protected readonly attention = inject(Attention);
  protected readonly doing = inject(Doing);
  protected readonly menu = inject(FileMenu);
  protected readonly handOver = inject(HandOver);
  protected readonly remarks = inject(Remarks);
  protected readonly words = WORDS;
  protected readonly keysOf = keysOf;
  protected readonly all = LETTERS;
  protected readonly text = textOf;
  protected readonly against = comparedWith;
  /** A document can be read at once. Another file waits until it is known whether something in it has changed, or it would be drawn twice. What the person has written is there without its file too. */
  protected readonly ready = computed(() => {
    const sheet = this.sheets.sheet();
    return sheet !== null && (sheet.before !== undefined || this.sheets.mode() === 'read') && (sheet.file !== null || (sheet.draft !== null && (sheet.theirs !== null || sheet.draft.stamp === null)));
  });

  /** A path in the text leads there with Ctrl and a click, as on the screen of a terminal. The person has the name of the file, so none is looked for that only has the same one. */
  protected readonly follower: Follower = {
    visit: () => this.sheets.visit(),
    find: async (words) => await this._leads.find(words, { document: this.sheets.front()?.path ?? null }),
    over: (lead) => { void this._leads.point(lead === null ? null : { ...lead, words: lead.files[0] ?? '', addresses: [] }); },
    pressed: ({ words, line, files }, at) => { this._which.ask({ words, files, ...at, choose: (path) => { this.go({ path, line }); } }); },
  };

  private readonly _work = inject(FolderWork);
  private readonly _leads = inject(Leads);
  private readonly _which = inject(WhichFile);

  constructor() {
    afterRenderEffect(() => {
      const sheet = this.sheets.sheet();
      const isThere = this.ready() || (sheet !== null && (sheet.picture !== null || sheet.trouble !== null));
      if (this.attention.wantsTheFile() && isThere) this.attention.arrive();
    });
  }

  protected name({ path }: Pick<Sheet, 'path'>): string {
    return lastPart(path);
  }

  protected where({ path }: Sheet): string {
    return placeOf(path, this._work.folders());
  }

  /** The same file at another time is another text. */
  protected keyOf({ path }: Sheet): string {
    const past = this.sheets.past();
    return past === null ? path : `${past.words}/${path}`;
  }

  protected locked({ file, draft }: Sheet): boolean {
    return draft === null && (file?.locked ?? null) !== null;
  }

  protected asLetters(name: string): LettersName {
    return LETTERS.find((one) => one === name) ?? 'utf-8';
  }

  protected go({ path, line }: Place): void {
    this.sheets.open(path, line);
    this.attention.toTheFile();
  }

  protected back(): void {
    this.sheets.back();
    this.attention.toTheFile();
  }

  /** The browser would leave this page for the one before it. */
  protected step(event: Event): void {
    event.preventDefault();
    if (this.sheets.front()?.before) this.back();
  }

  /** What there is to say about it. */
  protected says(sheet: Sheet): string {
    const { trouble, note, draft, file } = sheet;
    return trouble ?? note ?? (draft === null ? file?.locked ?? this._whatHasBecomeOf(sheet) : 'Not saved yet.');
  }

  protected shut(): void {
    this.sheets.shut();
    this.attention.toTheTerminal();
  }

  /** What the editor has taken for itself, its search for example, is not ours any more. */
  protected leave(event: Event): void {
    if (!event.defaultPrevented) this.shut();
  }

  /** Git may see a change where nobody else sees one. */
  private _whatHasBecomeOf({ path, before, file }: Sheet): string {
    const mark = this._work.folderOf(path)?.changed.find((changed) => samePath(changed.path, path))?.mark;
    if (mark === undefined) return '';
    return mark === 'changed' && before === file?.text ? 'Git sees a change, and the text is the same: the ends of its lines may differ, or its letters.' : MARKS[mark].words;
  }
}
