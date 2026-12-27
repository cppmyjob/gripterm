import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { USUAL_SETTINGS } from '@gripterm/core';
import type { TerminalView } from '@gripterm/protocol';
import { App } from '../app';
import { CONNECTION } from '../connection/connection';
import { addBrowserParts } from './browser-parts';
import { keyDown } from './keys';
import { findIn } from './look';
import { PretendConnection, deskWith } from './pretend-connection';

/** The whole page with a pretend program behind it. One at a time: every test opens its own. */
export let program = new PretendConnection();
export let page: ComponentFixture<App>;

export async function openPage(): Promise<void> {
  addBrowserParts();
  program = new PretendConnection();
  TestBed.configureTestingModule({ providers: [{ provide: CONNECTION, useValue: program }] });
  page = TestBed.createComponent(App);
  document.body.append(root());
  program.say({ kind: 'settings', settings: USUAL_SETTINGS });
  await page.whenStable();
}

export const root = (): HTMLElement => page.nativeElement as HTMLElement;

/** The program tells what is on the desk. */
export async function lay(terminals: readonly TerminalView[], over: Parameters<typeof deskWith>[1] = {}): Promise<void> {
  program.say(deskWith(terminals, over));
  await page.whenStable();
}

/** What a person can press or read, by what is written on it. */
export const find = (selector: string, words = ''): HTMLElement => findIn(root(), selector, words);
export const inFront = (): string => find('h1').textContent.trim();

export async function press(words: string): Promise<void> {
  find('button', words).click();
  await page.whenStable();
}

export const ALT = { altKey: true };

/** As if it was pressed wherever the person is now. */
export async function key(code: string, held: KeyboardEventInit = {}): Promise<KeyboardEvent> {
  const event = keyDown(code, held);
  (document.activeElement ?? document.body).dispatchEvent(event);
  await page.whenStable();
  return event;
}

export async function write(field: string, text: string): Promise<void> {
  const input = find(`input[name=${field}]`) as HTMLInputElement;
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await page.whenStable();
}

export async function send(): Promise<void> {
  find('form').dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true }));
  await page.whenStable();
}
