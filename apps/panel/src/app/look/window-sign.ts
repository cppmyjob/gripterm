import { DOCUMENT, Injectable, effect, inject } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { Desk } from '../desk/desk';

/** Two signs are all there is room for. */
const MOST = 9;
/** How large they are, and how far down they stand. */
const ONE_SIGN = { size: 20, down: 27.5 };
const TWO_SIGNS = { size: 15, down: 26 };

/** A warm circle with a number over the picture. It is as large as it can be: on the taskbar the whole icon has the height of a line. `colour` knows a colour of the window by its name. */
function withNumber(picture: string, count: number, colour: (name: string) => string): string {
  const [words, { size, down }] = count > MOST ? [`${MOST}+`, TWO_SIGNS] : [String(count), ONE_SIGN];
  const text = `<text x='20.5' y='${down}' text-anchor='middle' font-family='Segoe UI, Arial' font-weight='700' font-size='${size}' fill='${colour('base')}'>${words}</text>`;
  return picture.replace('</svg>', `<circle cx='20.5' cy='20.5' r='11.5' fill='${colour('wait')}'/>${text}</svg>`);
}

/** What stands for this window while something else covers it: its title and its icon say how many agents wait for the person. */
@Injectable()
export class WindowSign {
  constructor() {
    const [desk, title] = [inject(Desk), inject(Title)];
    const document = inject(DOCUMENT);
    const icon = document.querySelector('link[rel=icon]');
    const colour = (name: string): string => encodeURIComponent(getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim());
    const usual = icon?.getAttribute('href') ?? '';
    effect(() => {
      const count = desk.waiting();
      title.setTitle(count === 0 ? 'Gripterm' : `(${count}) Gripterm`);
      icon?.setAttribute('href', count === 0 ? usual : withNumber(usual, count, colour));
    });
  }
}
