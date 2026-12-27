import { TestBed } from '@angular/core/testing';
import { expect, it } from 'vitest';
import { CONNECTION } from '../connection/connection';
import { Desk } from '../desk/desk';
import { PretendConnection, terminal } from '../testing/pretend-connection';
import { TerminalHead } from './terminal-head';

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
