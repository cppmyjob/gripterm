import { DOCUMENT, Injectable, inject } from '@angular/core';
import type { GivenAway } from '@gripterm/protocol';
import { Menu } from '../board/menu';
import { Questions } from '../connection/questions';

/** Who wants to give something away, and where it is said what has come of it. Nothing is said when they have thought better of it. */
interface Wish {
  readonly what: GivenAway;
  readonly name: string;
  readonly beside: Element;
  readonly tells: (words: string | null) => void;
}

const NOT_COPIED = 'The browser does not let it be copied now.';

/** What the person has made is for others too: a theme or a workflow goes to somebody as a text or as a file. */
@Injectable()
export class Exports {
  private readonly _menu = inject(Menu);
  private readonly _questions = inject(Questions);
  private readonly _window = inject(DOCUMENT).defaultView;

  public ask({ what, name, beside, tells }: Wish): void {
    this._menu.ask(`Export \u201C${name}\u201D`, [
      { words: 'Copy', more: 'for a message', act: () => { void this._copy(what).then(tells); } },
      { words: 'Save as a file\u2026', act: () => { void this._save(what).then(tells); } },
    ], beside);
  }

  private async _copy(what: GivenAway): Promise<string> {
    const { refused, told } = await this._questions.ask(what.kind === 'workflow' ? { kind: 'workflow', id: what.id } : { kind: 'theme', theme: what });
    if (told === null) return refused;
    const done = what.kind === 'workflow' ? 'Copied. \u201CNew workflow\u201D reads it.' : 'Copied. \u201CImport\u2026\u201D reads it.';
    return await this._window?.navigator.clipboard.writeText(told.text).then(() => done, () => NOT_COPIED) ?? NOT_COPIED;
  }

  private async _save(what: GivenAway): Promise<string | null> {
    const { refused, told } = await this._questions.ask({ kind: 'give-away', what });
    if (told === null) return refused;
    return told.path === null ? null : `It lies here: ${told.path}`;
  }
}
