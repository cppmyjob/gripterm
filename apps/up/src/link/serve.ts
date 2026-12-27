import type { Author } from '@gripterm/core';
import type { DeskLetter, PageLetter } from '@gripterm/protocol';
import type { DeskKeeper } from '../desk/desk-keeper';
import type { Visitor } from './local-link';

/** Whoever comes through the door of this computer is the person at it. The letter itself is not asked. */
const THE_PERSON_HERE: Author = { kind: 'person', at: 'here' };

/** One page and the desk: its letters become commands, and what happens becomes letters. */
export function serve(visitor: Visitor, keeper: DeskKeeper, desk: () => DeskLetter): void {
  const does: { readonly [Kind in PageLetter['kind']]: (letter: Extract<PageLetter, { kind: Kind }>) => void } = {
    command: ({ id, deed }) => { void keeper.command(THE_PERSON_HERE, deed).then((answer) => { visitor.send({ kind: 'answer', id, ...answer }); }); },
    room: ({ size }) => { keeper.room(size); },
    watch: ({ terminal }) => { keeper.watch(visitor.id, terminal, (part) => { visitor.send({ kind: 'screen', terminal, part }); }); },
    unwatch: ({ terminal }) => { keeper.unwatch(visitor.id, terminal); },
    seen: ({ terminal, chars }) => { keeper.seen(visitor.id, terminal, chars); },
  };
  visitor.onLetter((letter) => { (does[letter.kind] as (letter: PageLetter) => void)(letter); });
  visitor.onLeave(() => { keeper.leave(visitor.id); });
  visitor.send(desk());
}
