import { DOCUMENT, Injectable, effect, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import type { WindowColours } from '@gripterm/core';
import { Desk } from '../desk/desk';
import { Looks } from './looks';

/** Two signs are all there is room for. */
const MOST = 9;
/** How large they are, and how far down they stand. */
const ONE_SIGN = { size: 20, down: 27.5 };
const TWO_SIGNS = { size: 15, down: 26 };

/** A warm circle with a number over the picture. It is as large as it can be: on the taskbar the whole icon has the height of a line. */
function withNumber(picture: string, count: number, { base, calls }: Pick<WindowColours, 'base' | 'calls'>): string {
  const [words, { size, down }] = count > MOST ? [`${MOST}+`, TWO_SIGNS] : [String(count), ONE_SIGN];
  const text = `<text x='20.5' y='${down}' text-anchor='middle' font-family='Segoe UI, Arial' font-weight='700' font-size='${size}' fill='${encodeURIComponent(base)}'>${words}</text>`;
  return picture.replace('</svg>', `<circle cx='20.5' cy='20.5' r='11.5' fill='${encodeURIComponent(calls)}'/>${text}</svg>`);
}

/** What stands for this window while something else covers it: its title and its icon say how many agents wait for the person. */
@Injectable()
export class WindowSign {
  constructor() {
    const [desk, title, looks] = [inject(Desk), inject(Title), inject(Looks)];
    const icon = inject(DOCUMENT).querySelector('link[rel=icon]');
    const usual = icon?.getAttribute('href') ?? '';
    effect(() => {
      const count = desk.waiting();
      title.setTitle(count === 0 ? 'Gripterm' : `(${count}) Gripterm`);
      icon?.setAttribute('href', count === 0 ? usual : withNumber(usual, count, looks.now().window));
    });
  }
}
