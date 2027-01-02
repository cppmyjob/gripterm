import { type ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CONNECTION } from '../connection/connection';
import { Questions } from '../connection/questions';
import { Desk } from '../desk/desk';
import { Shown } from '../desk/shown';
import { Sizes } from '../settings/sizes';
import { WhichFile } from '../look/which-file';
import { addBrowserParts } from '../testing/browser-parts';
import { PATIENTLY } from '../testing/patience';
import { PretendConnection } from '../testing/pretend-connection';
import { DocumentView } from './document-view';

let program = new PretendConnection();
let view: ComponentFixture<DocumentView>;
beforeEach(() => {
  addBrowserParts();
  program = new PretendConnection();
  TestBed.configureTestingModule({ providers: [Desk, Questions, Shown, Sizes, WhichFile, { provide: CONNECTION, useValue: program }] });
  view = TestBed.createComponent(DocumentView);
  view.componentRef.setInput('path', 'C:\\plan.md');
});
afterEach(() => { vi.restoreAllMocks(); });

const place = (): HTMLElement => view.nativeElement as HTMLElement;
const give = (text: string): void => { view.componentRef.setInput('text', text); view.detectChanges(); };
const drawn = async (words: string): Promise<void> => { await vi.waitFor(() => { expect(place().textContent).toContain(words); }, PATIENTLY); };

it('when another text comes before the first one is drawn only that one is, and nothing when the document is closed', async () => {
  give('one `a.ts`');
  give('two');
  await drawn('two');
  expect(place().textContent).not.toContain('one');
  give('three');
  view.destroy();
  await import('./document');
  await Promise.resolve();
  expect(place().textContent).not.toContain('three');
});

it('begins at the line somebody has named, and goes to the next one they name', async () => {
  const shows = vi.spyOn(HTMLElement.prototype, 'scrollIntoView');
  view.componentRef.setInput('goal', { line: 4 });
  give('# one\n\ntwo\nthree\n\nfour');
  await drawn('four');
  for (let time = 0; time < 2; time += 1) {
    view.componentRef.setInput('goal', { line: 6 });
    view.detectChanges();
  }
  // The same line is another wish: somebody has scrolled away meanwhile.
  expect(shows.mock.contexts.map((block) => (block as HTMLElement).textContent)).toStrictEqual(['two\nthree', 'four', 'four']);
});

it('tells the first line in sight, also when there is a table further down', async () => {
  const moved: number[] = [];
  view.componentInstance.moved.subscribe((line) => { moved.push(line); });
  give('# one\n\ntwo\n\nthree\n\n| a |\n|---|\n| b |\n');
  await drawn('three');
  const tops: Readonly<Record<string, number>> = { one: -80, two: -20, three: 30 };
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function where(this: HTMLElement) { return new DOMRect(0, this === place() ? 0 : tops[this.textContent] ?? 90, 9, 9); });
  // A row counts from its table, and stands at the top of that.
  place().dispatchEvent(new Event('scroll'));
  expect(moved).toStrictEqual([3]);
});

it('knows the lines of what is marked, from the first piece to the last, and without that of the piece that was pressed the last', async () => {
  document.body.append(place());
  give('# one\n\ntwo\ntwo again\n\n- three\n- four\n');
  await drawn('four');
  const [marked, words] = [document.getSelection(), (selector: string, number = 0): Node => place().querySelectorAll(selector)[number]?.firstChild ?? place()];
  const lines = (): unknown => view.componentInstance.lines();
  place().focus();
  expect(lines()).toBeNull();
  place().querySelector('p')?.click();
  expect(lines()).toStrictEqual([3, 3]);
  marked?.setBaseAndExtent(words('p'), 1, words('li', 1), 2);
  expect(lines()).toStrictEqual([3, 7]);
  marked?.setBaseAndExtent(words('li', 1), 2, words('h1'), 0);
  expect(lines()).toStrictEqual([1, 7]);
  // Three clicks mark a piece whole, up to the beginning of the next one.
  marked?.setBaseAndExtent(words('p'), 0, words('li'), 0);
  expect(lines()).toStrictEqual([3, 3]);
  // What is marked somewhere else is nobody's business here, and what was pressed in the text before is not in this one.
  marked?.selectAllChildren(document.head);
  expect(lines()).toStrictEqual([3, 3]);
  marked?.removeAllRanges();
  give('# another one');
  await drawn('another one');
  expect(lines()).toBeNull();
  place().querySelector('h1')?.click();
  place().blur();
  expect(lines()).toBeNull();
  view.destroy();
});

it('without a terminal nobody knows where its files are', async () => {
  give('See `a.ts`');
  await drawn('a.ts');
  expect(program.questions('find')).toStrictEqual([]);
});
