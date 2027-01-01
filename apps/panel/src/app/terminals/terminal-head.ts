import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { TerminalView } from '@gripterm/protocol';
import { Desk } from '../desk/desk';
import { keysOf } from '../look/this-system';
import { isFirst } from './presses';
import { startedWith, whenItHears } from './words';
import { type Field, type WrittenDown, WritingDown } from './writing-down';

/** With little room a text breaks between its parts and not in one of them. */
const whole = (part: string): string => part.replaceAll(' ', '\u00A0');

/** What becomes of one that closes by itself. As long as the person has it before them it stays. */
const CLOSES = { later: ', closes when it is done', now: ', done: closes when you go on to another one', wanted: ', to be closed: goes when you go on to another one' } as const;

/** Which terminal this is, and what can be done with it as a whole. */
@Component({
  selector: 'g-terminal-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WritingDown],
  template: `
    @if (writing(); as field) {
      <g-writing-down [terminal]="terminal()" [first]="field" (written)="writing() !== null && written.emit($event)" />
    } @else {
      <h1><button type="button" [title]="terminal().name + '\n\nPress it to write another name (' + keysOf('Alt+E') + ')'" (click)="write.emit('name')">{{ terminal().name }}</button></h1>
      <button type="button" class="note" [class.none]="terminal().note === null" [title]="'Your own words about it. They stand in the list too, until you take them away (' + keysOf('Alt+E') + ', then Tab)'" (click)="write.emit('note')">{{ terminal().note ?? 'note' }}</button>
    }
    @if (terminal().openedBy; as opener) { <p class="opened" title="An agent there has opened this terminal, and knows it by this number">t{{ terminal().address.number }}, opened by {{ opener }}{{ closes() }}</p> }
    <p class="agent" [title]="startedWith(terminal())">{{ desk.agentOf(terminal().agent).title }}@if (terminal().works; as works) {, {{ works }}}</p>
    <p class="folder" [title]="terminal().folder"><bdi>{{ terminal().folder }}</bdi></p>
    @if (told(); as news) {
      <button type="button" class="told" [title]="news.title" (mousedown)="$event.preventDefault()" (click)="isFirst($event) && heard()"><span class="long">{{ news.long }}</span><span class="short">{{ news.short }}</span><span class="more">{{ news.more }}</span></button>
    }
    @if (writers(); as mail) { <p class="told" [title]="mail.title">{{ mail.words }}</p> }
    <button type="button" class="quiet" (click)="isFirst($event) && closing.emit()">Close</button>
  `,
  styles: `
    :host { display: flex; align-items: center; gap: 12px; min-width: 0; padding: 0 12px 0 16px; border-bottom: 1px solid var(--field); container-type: inline-size; }
    g-writing-down { flex: 0 1 auto; }
    button { flex: none; }
    h1 { display: flex; flex: 0 1 auto; min-width: 0; margin: 0 -9px; }
    /* The name is written where it stands, and so is the note. */
    h1 button, .note { flex: 0 1 auto; min-width: 0; min-height: 0; padding: 3px 8px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: text; }
    h1 button { background: none; font: 600 16px/1.3 var(--text); }
    .note { background: var(--veil); font: 400 13px/1.3 var(--text); }
    .none { background: none; color: var(--dim); }
    h1 button:hover, .note:hover { background: var(--field); }
    p { flex: none; margin: 0; overflow: hidden; color: var(--dim); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
    /* The end of a path says more than its beginning, so the beginning is what is cut. */
    .folder { flex: 1 1 0; direction: rtl; text-align: left; }
    .opened { flex: 0 1 auto; min-width: 60px; }
    .told { flex: 0 1 auto; min-width: 120px; overflow: hidden; border-left: 3px solid var(--ink); text-overflow: ellipsis; white-space: nowrap; }
    .short { display: none; }
    /* Beside the files there is little room. What the list says too gives way, and the longest words take two rows. */
    @container (max-width: 760px) {
      h1 { min-width: 96px; }
      kbd, .opened, .agent, .folder, .none { display: none; }
      .told { min-width: 0; max-width: 128px; padding-block: 0; font-size: 12px; line-height: 1.2; text-align: left; white-space: normal; }
      .short { display: inline; }
      .long { display: none; }
      .quiet { margin-left: auto; }
    }
  `,
})
export class TerminalHead {
  public readonly terminal = input.required<TerminalView>();
  /** Where the person has begun to write about it; null when they do not. */
  public readonly writing = input.required<Field | null>();
  public readonly write = output<Field>();
  public readonly written = output<WrittenDown>();
  public readonly closing = output();

  protected readonly desk = inject(Desk);
  protected readonly isFirst = isFirst;
  protected readonly startedWith = startedWith;
  protected readonly keysOf = keysOf;
  protected readonly closes = computed(() => { const when = this.terminal().closes; return when === null ? '' : CLOSES[when]; });
  /** The first news its agent is still to hear of those it has opened, and how many there are behind it; null when there is none. */
  protected readonly told = computed(() => {
    const [first, ...others] = this.terminal().owed;
    if (first === undefined) return null;
    const { from, answer } = first;
    const behind = others.length === 0 ? '' : whole(` and ${others.length} more`);
    return { long: whole(answer === null ? `t${from} stopped without an answer` : `t${from} answered: ${answer}`), short: whole(`t${from}: ${answer ?? 'no answer'}`), more: `${behind}, ${whole('not told yet')}`, title: `${whenItHears(this.terminal(), this.desk.clock().passed)}. Press it when you have said it yourself` };
  });

  /** Who has written to its agent, which has not heard of it yet; null when nobody has, or when it hears of it together with other news. */
  protected readonly writers = computed(() => {
    const { mail, owed } = this.terminal();
    if (mail.length === 0 || owed.length > 0) return null;
    const all = [...new Set(mail.map(({ from }) => from))].map((number) => `t${number}`);
    return { words: `${whole(`${all.join(', ')} ${all.length === 1 ? 'has' : 'have'} written`)}, ${whole('not told yet')}`, title: mail.map(({ from, words }) => `t${from}: ${words}`).join('\n\n') };
  });

  protected heard(): void {
    const { address: terminal, owed: [first] } = this.terminal();
    if (first !== undefined) void this.desk.ask({ kind: 'drop-owed', terminal, from: first.from });
  }
}
