import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import type { ThemeView } from '@gripterm/protocol';

/** A small window in the colours of a theme: one that waits for the person, one at work, and a word of a program. */
@Component({
  selector: 'g-theme-picture',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <i class="bar" [style.background]="colours().bar"></i>
    <span class="side" [style.background]="colours().side">
      <i [style.background]="colours().calls"></i><b [style.background]="colours().ink"></b>
      <i [style.background]="colours().work"></i><b [style.background]="colours().dim"></b>
    </span>
    <span class="text"><strong [style.color]="colours().ink">Aa</strong><code [style.color]="colours()['c-word']">fn</code><code [style.color]="colours()['c-text']">"ok"</code></span>
  `,
  styles: `
    :host { display: grid; grid-template: 9px minmax(0, 1fr) / 31px minmax(0, 1fr); width: 100%; height: 61px; overflow: hidden; border: 1px solid var(--edge); border-radius: 5px; }
    .bar { grid-column: 1 / -1; }
    .side { display: grid; grid-template-columns: 7px 10px; gap: 7px 5px; place-content: center start; align-items: center; padding-left: 6px; }
    .side i { height: 7px; border-radius: 50%; }
    .side b { height: 2px; }
    .text { display: flex; align-items: flex-end; gap: 6px; padding: 0 7px 8px 6px; overflow: hidden; }
    strong { font: 600 16px/1 var(--text); }
    code { font: 11px/1.1 var(--mono); }
  `,
  host: { 'aria-hidden': 'true', '[style.background]': 'colours().base' },
})
export class ThemePicture {
  public readonly colours = input.required<NonNullable<ThemeView['small']>>();
}
