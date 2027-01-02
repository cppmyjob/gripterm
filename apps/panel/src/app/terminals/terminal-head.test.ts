import { type ComponentFixture, TestBed } from '@angular/core/testing';
import type { TerminalView } from '@gripterm/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { CONNECTION } from '../connection/connection';
import { Desk } from '../desk/desk';
import { Shown } from '../desk/shown';
import { Sizes } from '../settings/sizes';
import { PretendConnection, terminal } from '../testing/pretend-connection';
import { TerminalHead } from './terminal-head';
import type { WrittenDown } from './writing-down';

let head: ComponentFixture<TerminalHead>;
let heard: WrittenDown[];
afterEach(() => { head.destroy(); });

/** Somebody writes about a terminal, and has begun in this field. */
async function begin(where: 'name' | 'note', over: Partial<TerminalView> = {}): Promise<void> {
  TestBed.configureTestingModule({ providers: [Desk, Shown, Sizes, { provide: CONNECTION, useValue: new PretendConnection() }] });
  head = TestBed.createComponent(TerminalHead);
  heard = [];
  head.componentInstance.written.subscribe((written) => { heard.push(written); });
  head.componentRef.setInput('terminal', terminal(1, { kind: 'idle' }, over));
  head.componentRef.setInput('writing', where);
  document.body.append(head.nativeElement as HTMLElement);
  await head.whenStable();
}
function field(name: 'note' | 'title'): HTMLInputElement {
  const input = (head.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`input[name=${name}]`);
  if (input === null) throw new Error(`no field for the ${name}`);
  return input;
}
const enter = (): void => { field('title').form?.dispatchEvent(new SubmitEvent('submit', { cancelable: true })); };
const leave = (from: HTMLElement, to: HTMLElement | null = null): void => { from.dispatchEvent(new FocusEvent('focusout', { bubbles: true, relatedTarget: to })); };

describe('a name', () => {
  it.each([['half a na', 'half a na'], [null, null]])('that the conversation gets meanwhile does not take the place of what is being written: %s. And when nothing was written, that name stays', async (written, wanted) => {
    await begin('name');
    field('title').value = written ?? field('title').value;
    head.componentRef.setInput('terminal', terminal(1, { kind: 'idle' }, { name: 'from the conversation' }));
    await head.whenStable();
    expect(field('title').value).toBe(written ?? 'task 1');
    leave(field('title'));
    expect(heard).toStrictEqual([{ name: wanted, note: null }]);
  });

  it('is a word of the person with Enter, also when it stands there already. Going away from the field without a word is none, and an empty field neither', async () => {
    await begin('name');
    enter();
    for (const text of [' checkout ', '  ']) { field('title').value = text; enter(); }
    field('title').value = 'task 1';
    leave(field('title'));
    expect(heard.map(({ name }) => name)).toStrictEqual(['task 1', 'checkout', null, null]);
  });

  it('is not said by a field that is taken away and says goodbye', async () => {
    await begin('name');
    field('title').value = 'new';
    head.componentRef.setInput('writing', null);
    leave(field('title'));
    expect(heard).toStrictEqual([]);
  });
});

describe('a note', () => {
  it('has a field of its own, and Enter there says nothing about a name that somebody else has made up', async () => {
    await begin('note', { note: 'waits for Ben' });
    expect([document.activeElement === field('note'), field('note').value, field('note').maxLength]).toStrictEqual([true, 'waits for Ben', 40]);
    field('note').value = ' waits for Ann ';
    enter();
    field('note').value = '';
    enter();
    expect(heard).toStrictEqual([{ name: null, note: 'waits for Ann' }, { name: null, note: '' }]);
  });

  it('can be written after the name, and both are kept', async () => {
    await begin('name');
    field('title').value = 'checkout';
    leave(field('title'), field('note'));
    expect(heard).toStrictEqual([]);
    field('note').focus();
    field('note').value = 'waits for Ben';
    enter();
    expect(heard).toStrictEqual([{ name: 'checkout', note: 'waits for Ben' }]);
  });

  it('stays as it was when nothing is written, and after Escape so does everything', async () => {
    await begin('note', { note: 'waits for Ben' });
    enter();
    field('note').value = 'x';
    field('note').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(heard).toStrictEqual([{ name: null, note: null }, { name: null, note: null }]);
  });
});
