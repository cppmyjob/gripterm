import type { Address, Arrangement, Author, BoardArrangement, DIALS, ListArrangement, Settings, ThemeChoice, Way } from '@gripterm/core';
import type { BoardLetter, DeskLetter, PageLetter, ProgramLetter, Question } from '@gripterm/protocol';
import type { DeskKeeper } from '../desk/desk-keeper';
import type { Folders } from '../system/system';
import type { Answered } from './answers';
import type { Visitor } from './local-link';

/** Whoever comes through the door of this computer is the person at it. The letter itself is not asked. */
const THE_PERSON_HERE: Author = { kind: 'person', at: 'here' };

interface Desk {
  readonly keeper: DeskKeeper;
  readonly letter: () => DeskLetter;
  readonly board: () => BoardLetter;
}

/** What belongs to the window the person looks into, and not to the desk. */
interface Around {
  readonly settings: {
    readonly letter: () => ProgramLetter;
    readonly turn: (setting: keyof typeof DIALS, way: Way) => void;
    readonly arrange: (files: Arrangement) => void;
    readonly arrangeList: (list: ListArrangement) => void;
    readonly arrangeBoard: (board: BoardArrangement) => void;
    readonly openMarkdown: (how: Settings['markdown']) => void;
    readonly chooseTheme: (theme: ThemeChoice) => void;
    readonly chooseFont: (font: string | null) => void;
    /** The person has gone to this terminal. */
    readonly bringToFront: (terminal: Address) => void;
  };
  /** The theme of the window, and those the person can choose from. */
  readonly look: () => ProgramLetter;
  readonly folders: Folders;
  /** About the files of this computer. Only this door hears such questions: a relay has none for them. */
  readonly answer: (question: Question) => Promise<Answered>;
  /** What a page hears beside the desk: what is under way with the servers of the repositories, and what the person has noted in their files. */
  readonly also: () => readonly ProgramLetter[];
}

/** One page and the program behind it: its letters become commands, and what happens becomes letters. */
export function serve(visitor: Visitor, { keeper, letter: desk, board }: Desk, { settings, look: colours, folders, answer, also }: Around): void {
  const does: { readonly [Kind in PageLetter['kind']]: (letter: Extract<PageLetter, { kind: Kind }>) => void } = {
    command: ({ id, deed }) => { void keeper.command(THE_PERSON_HERE, deed).then((done) => { visitor.send({ kind: 'answer', id, ...done }); }); },
    turn: ({ setting, way }) => { settings.turn(setting, way); },
    arrange: ({ files }) => { settings.arrange(files); },
    'arrange-list': ({ list }) => { settings.arrangeList(list); },
    'arrange-board': ({ board: how }) => { settings.arrangeBoard(how); },
    markdown: ({ opens }) => { settings.openMarkdown(opens); },
    look: ({ theme, font }) => {
      if (theme !== undefined) settings.chooseTheme(theme);
      if (font !== undefined) settings.chooseFont(font);
    },
    browse: ({ id, folder }) => { void folders.ask(folder).then((choice) => { visitor.send({ kind: 'browsed', id, ...choice }); }); },
    unbrowse: () => { folders.close(); },
    question: ({ id, question }) => { void answer(question).then((answered) => { visitor.send({ kind: 'told', id, ...answered }); }); },
    room: ({ size }) => { keeper.room(size); },
    watch: ({ terminal }) => {
      settings.bringToFront(terminal);
      keeper.watch(visitor.id, terminal, (part) => { visitor.send({ kind: 'screen', terminal, part }); });
    },
    unwatch: ({ terminal }) => { keeper.unwatch(visitor.id, terminal); },
    seen: ({ terminal, chars }) => { keeper.seen(visitor.id, terminal, chars); },
    view: ({ terminal }) => { keeper.view(visitor.id, terminal); },
    hold: ({ terminals }) => { keeper.hold(visitor.id, terminals); },
  };
  visitor.onLetter((letter) => { (does[letter.kind] as (letter: PageLetter) => void)(letter); });
  visitor.onLeave(() => {
    keeper.leave(visitor.id);
    // Nobody is there any more to hear what is chosen.
    folders.close();
  });
  // The page measures its room for a terminal by how big the text is, so it has to know that first.
  visitor.send(settings.letter());
  // And nobody is to see a terminal in other colours first.
  visitor.send(colours());
  // Before the desk, here and always: nobody is to stand in no workflow, not even for a moment, who has a place.
  visitor.send(board());
  visitor.send(desk());
  visitor.send({ kind: 'words', words: keeper.words });
  for (const letter of also()) visitor.send(letter);
}
