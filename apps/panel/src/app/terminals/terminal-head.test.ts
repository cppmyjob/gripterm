import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { CONNECTION } from '../connection/connection';
import { Desk } from '../desk/desk';
import { PretendConnection, terminal } from '../testing/pretend-connection';
import { TerminalHead } from './terminal-head';

/** Somebody writes another name. */
async function begin(names: (string | null)[]): Promise<{ readonly head: ComponentFixture<TerminalHead>; readonly field: HTMLInputElement }> {
  TestBed.configureTestingModule({ providers: [Desk, { provide: CONNECTION, useValue: new PretendConnection() }] });
  const head = TestBed.createComponent(TerminalHead);
  head.componentInstance.named.subscribe((name) => { names.push(name); });
  head.componentRef.setInput('terminal', terminal(1));
  head.componentRef.setInput('naming', true);
  await head.whenStable();
  const field = (head.nativeElement as HTMLElement).querySelector('input');
  if (field === null) throw new Error('no field');
  return { head, field };
}

it.each([['half a na', 'half a na'], [null, null]])('a name that the conversation gets meanwhile does not take the place of what is being written: %s. And when nothing was written, that name stays', async (written, wanted) => {
  const names: (string | null)[] = [];
  const { head, field } = await begin(names);
  field.value = written ?? field.value;
  head.componentRef.setInput('terminal', terminal(1, { kind: 'idle' }, { name: 'from the conversation' }));
  await head.whenStable();
  expect(field.value).toBe(written ?? 'task 1');
  field.dispatchEvent(new FocusEvent('blur'));
  expect(names).toStrictEqual([wanted]);
});

it('Enter is a word of the person, also about the name that stands there already. Going away from the field without a word is none, and an empty field neither', async () => {
  const names: (string | null)[] = [];
  const { head, field } = await begin(names);
  const enter = (): void => { field.form?.dispatchEvent(new SubmitEvent('submit', { cancelable: true })); };
  enter();
  field.value = ' checkout ';
  enter();
  field.value = '  ';
  enter();
  field.value = 'task 1';
  field.dispatchEvent(new FocusEvent('blur'));
  expect(names).toStrictEqual(['task 1', 'checkout', null, null]);
  head.destroy();
});

it('a field that is taken away says goodbye, and that is not another name', async () => {
  TestBed.configureTestingModule({ providers: [Desk, { provide: CONNECTION, useValue: new PretendConnection() }] });
  const head = TestBed.createComponent(TerminalHead);
  const names: (string | null)[] = [];
  head.componentInstance.named.subscribe((name) => { names.push(name); });
  head.componentRef.setInput('terminal', terminal(1));
  head.componentRef.setInput('naming', true);
  await head.whenStable();
  const field = (head.nativeElement as HTMLElement).querySelector('input');
  if (field === null) throw new Error('no field');
  field.value = 'new';
  head.componentRef.setInput('naming', false);
  field.dispatchEvent(new FocusEvent('blur'));
  expect(names).toStrictEqual([]);
});
