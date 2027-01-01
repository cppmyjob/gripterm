import { ChangeDetectionStrategy, Component, ElementRef, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { FocusFirst } from '../look/focus-first';
import { isFirst } from '../terminals/presses';
import { Board } from './board';
import { Bringing } from './bringing';
import { Flows } from './flows';
import { backsOf } from './widths';

/** As the style has them: how high a line is, and how far down the first one begins. */
const LINE = 20;
const ABOVE = 8;
/** As the core has it. */
const MOST_SIGNS = 48;
/** So many of those that could not be taken are named. */
const NAMED = 3;
/** Neutral ones, and without any command: whoever tries them has other agents and other words. */
const EXAMPLES: readonly { readonly name: string; readonly text: string }[] = [
  { name: 'Three lines', text: 'Plan\nBuild\nCheck' },
  { name: 'Bug fix', text: '# Bug fix\n\n1. Reproduce: see it with your own eyes\n2. Find the cause\n3. Fix: with a test that was red before\n4. Check \u00B7 say: Try it as a user would \u00B7 with: QA' },
  { name: 'Release', text: '{\n  "name": "Release",\n  "stages": [\n    "Freeze",\n    { "name": "Test", "say": "Run all tests and tell me what fails" },\n    { "name": "Fix", "optional": true, "backTo": "Test" },\n    { "name": "Publish", "with": { "DevOps": "watches the servers" } }\n  ]\n}' },
];
const NAMES = new Intl.ListFormat('en');
const many = (count: number, one: string): string => `${count} ${one}${count === 1 ? '' : 's'}`;

/** One place for all ways to bring a workflow: its stages, one on each line, any text that has them, or a file. The diagram grows beside it, and nothing is on the board before the person puts it there. */
@Component({
  selector: 'g-new-workflow',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FocusFirst],
  template: `
    <header>
      <h3>New workflow</h3>
      <p>Write its stages, one on each line. Or paste any text that has them, or drop a file here.</p>
      @if (board.lanes().length > 0) { <button type="button" class="quiet" title="What you have written is still here the next time" (click)="isFirst($event) && bringing.hide()">Cancel</button> }
    </header>
    <div class="two">
      <div class="paper">
        <div class="bars" aria-hidden="true"><div [style.translate]="'0 ' + -rolled() + 'px'">@for (bar of bars(); track bar.line) { <i [class.bad]="bar.isWrong" [style.top.px]="bar.top">{{ bar.words }}</i> }</div></div>
        <textarea #field wrap="off" spellcheck="false" aria-label="The stages, or a text that has them" placeholder="Plan&#10;Code&#10;Review" [gFocusFirst]="bringing.isWanted()" [value]="bringing.text()" (input)="bringing.write(field.value)" (paste)="toTheFirst()" (scroll)="rolled.set(field.scrollTop)" (keydown.escape)="leave()"></textarea>
      </div>
      <div class="grows">
        @if (bringing.taken()?.workflow; as flow) {
          <div class="table" [class.alone]="flow.people.length === 0" [style.--cols]="'minmax(150px, 1fr) repeat(' + flow.people.length + ', minmax(50px, 104px))'" [style.--stages]="flow.stages.length">
            @if (flow.people.length > 0) {
              <div class="heads"><span></span>@for (who of flow.people; track who) { <span class="who busy">{{ who }}<button type="button" class="leave" title="Takes no part" [attr.aria-label]="'Leave out ' + who" (click)="isFirst($event) && bringing.leaveOut('people', who)">×</button></span> }</div>
            }
            @for (stage of flow.stages; track stage.id; let place = $index) {
              <div class="step" [style.grid-row]="place + 2">
                <div class="stage" [class.optional]="stage.optional" [class.asks-first]="stage.askMe" [class.last]="$last"><div class="box" [title]="stage.name + (stage.say === '' ? '' : ': ' + stage.say)"><span class="num">{{ place + 1 }}</span><b>{{ stage.name }}</b><span class="told">{{ stage.say }}</span>@if (flow.stages.length > 1) { <button type="button" class="leave" title="Leave it out" [attr.aria-label]="'Leave out ' + stage.name" (click)="isFirst($event) && bringing.leaveOut('stages', stage.name)">×</button> }</div></div>
                @for (who of flow.people; track who) { <div class="cards with">@if (stage.with[who] !== undefined) { <span class="does" [class.part]="stage.with[who] === ''">{{ stage.with[who] }}</span> }</div> }
              </div>
            }
            @for (back of backsOf(flow.stages); track back.from) { <i class="back" [style.grid-row]="back.to + ' / ' + back.from" [style.margin-left.px]="back.aside"></i> }
          </div>
        } @else { <p class="hint">The diagram grows here while you write.</p> }
      </div>
    </div>
    <div class="beside">
      <label for="flow-name">Name</label><input #name id="flow-name" autocomplete="off" placeholder="My workflow" [maxLength]="most" [value]="bringing.name()" (input)="bringing.named.set(name.value)">
      <button type="button" class="main" [disabled]="bringing.file() === null" (click)="isFirst($event) && put()">Put it on the board</button>
      <button type="button" (click)="isFirst($event) && file.click()">Open a file…</button><input #file type="file" hidden accept=".json,.md,.markdown,.txt,text/*,application/json" aria-label="A file with the stages" (change)="open(file)">
      <div class="found" role="status">
        @if (why(); as words) { <p>{{ words }}</p> } @else if (bringing.taken(); as taken) {
          <p><b>{{ many(taken.workflow.stages.length, 'stage') }}</b> from {{ taken.by }}.@if (taken.workflow.people.length > 0) { {{ names.format(taken.workflow.people) }} {{ taken.workflow.people.length === 1 ? 'takes' : 'take' }} part. }@if (taken.out > 0) { {{ taken.out }} left out. <button type="button" class="quiet" (click)="isFirst($event) && bringing.takeAll()">Take all</button> }</p>
          @for (one of taken.left.slice(0, named); track $index) { <p>Not taken from line {{ one.line }}: “{{ one.words }}”. {{ one.why }}</p> }
          @if (taken.left.length > named) { <p>And {{ taken.left.length - named }} more.</p> }
        } @else { <p class="hint">JSON, Markdown and plain text can be read.</p> }
      </div>
      <div class="examples"><span>Try</span>@for (one of examples; track one.name) { <button type="button" (click)="isFirst($event) && bringing.give(one.text)">{{ one.name }}</button> }</div>
    </div>
  `,
  styleUrls: ['./lane.css', './new-workflow.css'],
  host: { role: 'region', 'aria-label': 'New workflow' },
})
export class NewWorkflow {
  protected readonly board = inject(Board);
  protected readonly bringing = inject(Bringing);
  protected readonly isFirst = isFirst;
  protected readonly backsOf = backsOf;
  protected readonly many = many;
  protected readonly names = NAMES;
  protected readonly examples = EXAMPLES;
  protected readonly most = MOST_SIGNS;
  protected readonly named = NAMED;
  /** So far the text is scrolled up. */
  protected readonly rolled = signal(0);
  /** Why nothing of it can be taken. */
  protected readonly why = computed(() => {
    const [trouble, read] = [this.bringing.trouble(), this.bringing.read()];
    if (trouble !== null || read === null || !('wrong' in read)) return trouble;
    return read.wrong.line === null ? read.wrong.why : `Line ${read.wrong.line}: ${read.wrong.why}`;
  });
  /** Behind the lines a stage is from, with its number. Where several are from one line it has none. */
  protected readonly bars = computed(() => {
    const read = this.bringing.read();
    const lines = this.bringing.taken()?.lines ?? [];
    const wrong = read !== null && 'wrong' in read ? read.wrong.line : null;
    const top = (line: number): number => ABOVE + (line - 1) * LINE;
    if (wrong !== null) return [{ line: wrong, top: top(wrong), words: '!', isWrong: true }];
    return [...new Set(lines)].map((line) => ({ line, top: top(line), words: lines.indexOf(line) === lines.lastIndexOf(line) ? `${lines.indexOf(line) + 1}` : '', isWrong: false }));
  });

  private readonly _flows = inject(Flows);
  private readonly _injector = inject(Injector);
  private readonly _host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected async open(chooser: HTMLInputElement): Promise<void> {
    const [file] = chooser.files ?? [];
    // The same one can be chosen again, when somebody has mended it.
    chooser.value = '';
    if (file === undefined) return;
    await this.bringing.open(file);
    this.toTheFirst();
  }

  /** A long text that was brought has its stages further down. The first of them is seen. */
  protected toTheFirst(): void {
    afterNextRender(() => {
      const [first] = this.bars();
      for (const field of this._host.querySelectorAll('textarea')) field.scrollTop = (first?.top ?? 0) - LINE - ABOVE;
    }, { injector: this._injector });
  }

  protected async put(): Promise<void> {
    const file = this.bringing.file();
    if (file !== null && await this._flows.bring(file)) this.bringing.end();
  }

  /** Nothing is lost with that key. */
  protected leave(): void {
    if (this.bringing.text() === '') this.bringing.hide();
  }
}
