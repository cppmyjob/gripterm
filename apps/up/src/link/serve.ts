import type { Author, Settings, Way } from '@gripterm/core';
import type { DeskLetter, PageLetter, ProgramLetter } from '@gripterm/protocol';
import type { DeskKeeper } from '../desk/desk-keeper';
import type { Visitor } from './local-link';

/** Whoever comes through the door of this computer is the person at it. The letter itself is not asked. */
const THE_PERSON_HERE: Author = { kind: 'person', at: 'here' };

interface Desk {
  readonly keeper: DeskKeeper;
  readonly letter: () => DeskLetter;
}

interface Look {
  readonly letter: () => ProgramLetter;
  readonly turn: (setting: keyof Settings, way: Way) => void;
}

/** One page and the program behind it: its letters become commands, and what happens becomes letters. */
export function serve(visitor: Visitor, { keeper, letter: desk }: Desk, look: Look): void {
  const does: { readonly [Kind in PageLetter['kind']]: (letter: Extract<PageLetter, { kind: Kind }>) => void } = {
    command: ({ id, deed }) => { void keeper.command(THE_PERSON_HERE, deed).then((answer) => { visitor.send({ kind: 'answer', id, ...answer }); }); },
    turn: ({ setting, way }) => { look.turn(setting, way); },
    room: ({ size }) => { keeper.room(size); },
    watch: ({ terminal }) => { keeper.watch(visitor.id, terminal, (part) => { visitor.send({ kind: 'screen', terminal, part }); }); },
    unwatch: ({ terminal }) => { keeper.unwatch(visitor.id, terminal); },
    seen: ({ terminal, chars }) => { keeper.seen(visitor.id, terminal, chars); },
  };
  visitor.onLetter((letter) => { (does[letter.kind] as (letter: PageLetter) => void)(letter); });
  visitor.onLeave(() => { keeper.leave(visitor.id); });
  // The page measures its room for a terminal by how big the text is, so it has to know that first.
  visitor.send(look.letter());
  visitor.send(desk());
}
