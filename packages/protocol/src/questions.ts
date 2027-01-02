import { type Address, LETTERS, type Letters, type LettersName, type Model } from '@gripterm/core';
import { address } from './address';
import { type DoneView, isDoneView } from './done';
import type { Errand } from './errands';
import { type History, history } from './history';
import { type RemarkedFile, remarkedFields } from './remarks';
import { type Check, count, listOf, oneOf, orMissing, orNull, record, text, word, yesOrNo } from './shape';
import { type TaskView, taskFields } from './task';
import { type AboutThemes, themeAnswers, themeQuestions } from './themes';

/** A text as somebody reads and writes it: its lines end with \n, whatever they end with on the disk. Its path is whole and written as its machine writes it. */
export interface TextFile {
  readonly path: string;
  readonly text: string;
  /** Tells these bytes from any others the file has had. Whoever saves shows it, and nobody writes over what they have not seen. */
  readonly stamp: string;
  readonly letters: Letters;
  /** The file does not say in which letters it is written, and the person has not said it either. */
  readonly guessed: boolean;
  /** Why nothing can be saved here, or null. */
  readonly locked: string | null;
}

export interface Picture {
  /** What it is by its content, whatever its name says. */
  readonly type: string;
  /** Its bytes in Base64. */
  readonly data: string;
  readonly stamp: string;
}

/** What has become of a file since the last commit. New is what git does not know yet, added what it was told of. */
export type Mark = 'added' | 'changed' | 'clash' | 'gone' | 'moved' | 'new';

/** Paths are whole and written as their machine writes them. */
export interface ChangedFile {
  readonly path: string;
  readonly mark: Mark;
}

/** A file as a commit has left it. */
export interface CommittedFile extends ChangedFile {
  /** Its path before that commit, when it was another one. */
  readonly was: string | null;
}

/** A folder in which the agent of a terminal works. */
export interface WorkFolder {
  readonly path: string;
  /** Where it comes from: the terminal was opened there, the person has added it, the agent has named a file in it, or somebody has only opened it in the tree. */
  readonly why: 'added' | 'found' | 'opened' | 'own';
  /** It has come by itself, and the person has not said yet that they know. This is the name of the file that has brought it, and nothing when nobody remembers that. Left out when it is no news. */
  readonly news?: string | undefined;
  /** What keeps the versions of its files. */
  readonly keeper: 'git' | 'none' | 'svn';
  /** The number of the last commit; null when there is none. */
  readonly head: string | null;
  /** Not all of them when there are very many. */
  readonly changed: readonly ChangedFile[];
  readonly changedInAll: number;
  /** Its commits. Null when nobody has asked for them, or nobody knows them yet. */
  readonly history: History | null;
  /** A program of the person that shows more of it, by its name; null when they have none. */
  readonly tool: string | null;
  /** Why git does not say what is there now, in its own words. What it said before stays. */
  readonly trouble: string | null;
}

/** A file somebody works on. Times are told by how long ago: two machines may disagree about the clock. */
export interface RecentFile {
  readonly path: string;
  readonly agoMs: number;
  /** Null when it is as the last commit has it, or when nothing keeps its versions. */
  readonly mark: Mark | null;
  /** Lines that have come and gone since the last commit; null when nobody has counted them in this text. */
  readonly lines: { readonly more: number; readonly fewer: number } | null;
  /** The boxes in a list of things to do; null when it has none. */
  readonly boxes: { readonly ticked: number; readonly all: number } | null;
  /** Nobody has touched it since the person has committed it, and that was not long ago. These come after all others. */
  readonly committed?: true;
}

export interface Entry {
  readonly name: string;
  readonly isFolder: boolean;
  /** Git leaves it out. */
  readonly isIgnored: boolean;
  /** It is a repository by itself. */
  readonly isRepository: boolean;
}

/** What lies in one folder, in the order a person expects. */
export interface Listed {
  readonly path: string;
  /** Not all of them when there are very many. */
  readonly entries: readonly Entry[];
  readonly inAll: number;
  /** Why nobody can look into it, or null. */
  readonly trouble: string | null;
}

/** A conversation an agent has had, as a person looks for it. */
export interface EarlierView {
  readonly id: string;
  /** Its name, or its first words when it has none: as a terminal with it would be called. */
  readonly called: string;
  /** What the person has noted on the terminal that has it, or when that was left. */
  readonly note: string | null;
  readonly isNamed: boolean;
  readonly agoMs: number;
  /** A terminal has it, and its program runs. */
  readonly isOpen: boolean;
}

/** Files of a folder by their way from there, with / between the parts. */
export interface Named {
  readonly path: string;
  readonly files: readonly string[];
}

/** What somebody has written and not saved. */
export interface Draft {
  readonly path: string;
  readonly text: string;
  /** Of the file it was begun with; null when there was none. */
  readonly stamp: string | null;
  readonly letters: Letters;
  /** The person has seen what somebody else has written there and wants this instead of all of it. */
  readonly insists?: true;
}

/**
 * What a page may ask about the files of a machine and the agents on it, and what it hears.
 *
 * These are no commands: nothing on the desk changes, and the core has nothing to decide.
 */
interface Subjects extends AboutThemes {
  /**
   * Where the agent of a terminal works, and on what. There may be a reason to look at all of
   * it anew, and the person may have done something with one file or folder just now. What is
   * known comes at once. When there may be more a little later, `again` says after how long.
   * `opened` are repositories inside of the others that somebody looks into. The commits are
   * looked for only when somebody wants to see them.
   */
  readonly work: {
    readonly ask: { readonly terminal: Address; readonly anew: boolean; readonly touched: string | null; readonly opened: readonly string[]; readonly commits?: true };
    readonly told: { readonly folders: readonly WorkFolder[]; readonly recent: readonly RecentFile[]; readonly again: number | null };
  };
  /** Which conversations this agent has had in a folder, the last one first and not all of them. None when it cannot say. */
  readonly earlier: { readonly ask: { readonly agent: string; readonly folder: string }; readonly told: { readonly conversations: readonly EarlierView[] } };
  /** Which models this agent offers just now. None when it cannot say. */
  readonly models: { readonly ask: { readonly agent: string }; readonly told: { readonly models: readonly Model[] } };
  /** `known` is the stamp of what the page has. When the file is still that, neither a text nor a picture comes back. The person may say in which letters to read it. They may have said it of an earlier text, and then one that says it itself counts for more. */
  readonly file: {
    readonly ask: { readonly path: string; readonly known: string | null; readonly letters: LettersName | null; readonly ofEarlier?: boolean | undefined };
    readonly told: { readonly isThere: boolean; readonly file: TextFile | null; readonly picture: Picture | null };
  };
  readonly folders: { readonly ask: { readonly paths: readonly string[] }; readonly told: { readonly folders: readonly Listed[] } };
  /** Every file in these folders that git does not leave out, to be looked for by name. Repositories that lie in them stand by themselves. */
  readonly names: { readonly ask: { readonly folders: readonly string[] }; readonly told: { readonly folders: readonly Named[] } };
  /** Makes an empty file or a folder, and the folders before it that its name has. Nothing is written over. */
  readonly make: { readonly ask: { readonly folder: string; readonly name: string; readonly what: 'file' | 'folder' }; readonly told: { readonly path: string } };
  /** Gives a file or a folder another name in the same place. Nothing is written over. */
  readonly rename: { readonly ask: { readonly path: string; readonly name: string }; readonly told: { readonly path: string } };
  /** Moves it to the Recycle Bin of that computer, or leaves it where it is. */
  readonly recycle: { readonly ask: { readonly path: string }; readonly told: object };
  /** The text of the file as the last commit has it; null when there is none. */
  readonly before: { readonly ask: { readonly path: string; readonly letters: LettersName | null }; readonly told: { readonly text: string | null } };
  /** What a commit of the repository in this folder has changed. Of a merge that is everything it has brought. */
  readonly commit: { readonly ask: { readonly folder: string; readonly id: string }; readonly told: { readonly files: readonly CommittedFile[]; readonly inAll: number } };
  /** A file as this commit has left it, or as it was the last time when it was deleted there, and the text it had before that. */
  readonly change: { readonly ask: { readonly folder: string; readonly id: string; readonly path: string; readonly was: string | null }; readonly told: { readonly file: TextFile | null; readonly picture: Picture | null; readonly before: string | null } };
  /**
   * Which files somebody means by these words, for each of them: none, one or several. They
   * were read in a terminal, or in a document of its agent. With `everywhere` one that is not
   * where it should be is looked for by its name, and so is one that is only a name.
   */
  readonly find: { readonly ask: { readonly terminal: Address; readonly document: string | null; readonly words: readonly string[]; readonly everywhere: boolean }; readonly told: { readonly files: readonly (readonly string[])[] } };
  /**
   * Begins what a person wants of the servers of a repository: to ask each of these, or to
   * fetch from or send to the first of them. It is done with the branch and up to the commit
   * they have seen, and with nothing when these are not there any more. `theirs` is where a
   * push has to find the server: at this commit, without such a branch when it is empty, or
   * anywhere when it is null. How it goes on is told by a letter of its own.
   */
  readonly errand: { readonly ask: { readonly folder: string; readonly what: Errand['what']; readonly branch: string; readonly head: string | null; readonly servers: readonly string[]; readonly theirs: string | null }; readonly told: object };
  /** They are sure about what it has asked them. It goes on with the branch and the server it has asked about, whichever are shown by now. */
  readonly sure: { readonly ask: { readonly folder: string }; readonly told: object };
  /** Stops it, or takes away how it has ended. */
  readonly cancel: { readonly ask: { readonly folder: string }; readonly told: object };
  /** Another server than the one git would take. */
  readonly server: { readonly ask: { readonly folder: string; readonly branch: string; readonly way: 'pull' | 'push'; readonly server: string }; readonly told: object };
  /** Opens the folder in the program that shows more of it. */
  readonly tool: { readonly ask: { readonly folder: string }; readonly told: object };
  /** One that a document shows, by the address that is written there. */
  readonly picture: { readonly ask: { readonly document: string; readonly address: string }; readonly told: { readonly picture: Picture } };
  /** Keeps a copy of a picture that somebody has dragged here from another program, and tells where. The page does not hear where the picture itself lies. */
  readonly copy: { readonly ask: { readonly name: string; readonly data: string }; readonly told: { readonly path: string } };
  /** Opens something in another program on that machine: a file in the editor of the person or in its folder, a page of the web in their browser. */
  readonly elsewhere: { readonly ask: { readonly what: 'browser' | 'editor' | 'folder'; readonly path: string; readonly line: number | null }; readonly told: object };
  /**
   * Writes the file when it is still the one with this stamp; without a stamp it must not
   * be there yet. Otherwise nothing is written: `stamp` is null then, and `now` is what is
   * there, or null when nothing is.
   */
  readonly save: { readonly ask: Draft; readonly told: { readonly stamp: string | null; readonly now: TextFile | null } };
  /** Keeps a draft while the page may be loaded again, or forgets it. */
  readonly draft: { readonly ask: { readonly path: string; readonly draft: Draft | null }; readonly told: object };
  readonly drafts: { readonly ask: object; readonly told: { readonly drafts: readonly Draft[] } };
  /** From now on these are all the remarks about that file. */
  readonly remark: { readonly ask: RemarkedFile; readonly told: object };
  /** The file of a workflow as it is written now, and where it lies: somebody may want to give it away, or to mend it. */
  readonly workflow: { readonly ask: { readonly id: string }; readonly told: { readonly path: string; readonly text: string } };
  /** What was written down for the piece of work with this number that nobody has begun yet. */
  readonly task: { readonly ask: { readonly number: number }; readonly told: TaskView };
  /** What is done in this workflow: of late, or what lies behind the one with that number in the list. */
  readonly done: { readonly ask: { readonly workflow: string; readonly behind: number | null }; readonly told: { readonly done: readonly DoneView[]; readonly isMore: boolean } };
}
export type Subject = keyof Subjects;
export type Question<Kind extends Subject = Subject> = { [One in Kind]: { readonly kind: One } & Subjects[One]['ask'] }[Kind];
export type Told<Kind extends Subject = Subject> = { [One in Kind]: { readonly kind: One } & Subjects[One]['told'] }[Kind];

const yes: Check<true> = (value) => value === true;
const lettersName = word(...LETTERS);
const letters = record<Letters>({ name: lettersName, marked: yesOrNo, ends: orMissing(word('\r', '\r\n')) });
const draftFields = { path: text, text, stamp: orNull(text), letters, insists: orMissing(yes) };
/** Such a text lies on the disk too. */
export const isDraft = record<Draft>(draftFields);
const textFile = record<TextFile>({ path: text, text, stamp: text, letters, guessed: yesOrNo, locked: orNull(text) });
const picture = record<Picture>({ type: text, data: text, stamp: text });

const mark: Check<Mark> = word('added', 'changed', 'clash', 'gone', 'moved', 'new');
const workFolder = record<WorkFolder>({
  path: text, why: word('added', 'found', 'opened', 'own'), news: orMissing(text), keeper: word('git', 'none', 'svn'), head: orNull(text), changed: listOf(record<ChangedFile>({ path: text, mark })), changedInAll: count, history: orNull(history), tool: orNull(text), trouble: orNull(text),
});
const recentFile = record<RecentFile>({
  path: text, agoMs: count, mark: orNull(mark),
  lines: orNull(record<NonNullable<RecentFile['lines']>>({ more: count, fewer: count })),
  boxes: orNull(record<NonNullable<RecentFile['boxes']>>({ ticked: count, all: count })),
  committed: orMissing(yes),
});

const entry = record<Entry>({ name: text, isFolder: yesOrNo, isIgnored: yesOrNo, isRepository: yesOrNo });

export const isQuestion: Check<Question> = oneOf<Question>(
  record<Question<'work'>>({ kind: word('work'), terminal: address, anew: yesOrNo, touched: orNull(text), opened: listOf(text), commits: orMissing(yes) }),
  record<Question<'earlier'>>({ kind: word('earlier'), agent: text, folder: text }),
  record<Question<'models'>>({ kind: word('models'), agent: text }),
  record<Question<'folders'>>({ kind: word('folders'), paths: listOf(text) }),
  record<Question<'names'>>({ kind: word('names'), folders: listOf(text) }),
  record<Question<'make'>>({ kind: word('make'), folder: text, name: text, what: word('file', 'folder') }),
  record<Question<'rename'>>({ kind: word('rename'), path: text, name: text }),
  record<Question<'recycle'>>({ kind: word('recycle'), path: text }),
  record<Question<'file'>>({ kind: word('file'), path: text, known: orNull(text), letters: orNull(lettersName), ofEarlier: orMissing(yesOrNo) }),
  record<Question<'before'>>({ kind: word('before'), path: text, letters: orNull(lettersName) }),
  record<Question<'commit'>>({ kind: word('commit'), folder: text, id: text }),
  record<Question<'change'>>({ kind: word('change'), folder: text, id: text, path: text, was: orNull(text) }),
  record<Question<'find'>>({ kind: word('find'), terminal: address, document: orNull(text), words: listOf(text), everywhere: yesOrNo }),
  record<Question<'errand'>>({ kind: word('errand'), folder: text, what: word('check', 'pull', 'push'), branch: text, head: orNull(text), servers: listOf(text), theirs: orNull(text) }),
  record<Question<'sure'>>({ kind: word('sure'), folder: text }),
  record<Question<'cancel'>>({ kind: word('cancel'), folder: text }),
  record<Question<'server'>>({ kind: word('server'), folder: text, branch: text, way: word('pull', 'push'), server: text }),
  record<Question<'tool'>>({ kind: word('tool'), folder: text }),
  record<Question<'picture'>>({ kind: word('picture'), document: text, address: text }),
  record<Question<'copy'>>({ kind: word('copy'), name: text, data: text }),
  record<Question<'elsewhere'>>({ kind: word('elsewhere'), what: word('browser', 'editor', 'folder'), path: text, line: orNull(count) }),
  record<Question<'save'>>({ kind: word('save'), ...draftFields }),
  record<Question<'draft'>>({ kind: word('draft'), path: text, draft: orNull(isDraft) }),
  record<Question<'drafts'>>({ kind: word('drafts') }),
  record<Question<'remark'>>({ kind: word('remark'), ...remarkedFields }),
  record<Question<'workflow'>>({ kind: word('workflow'), id: text }),
  record<Question<'task'>>({ kind: word('task'), number: count }),
  record<Question<'done'>>({ kind: word('done'), workflow: text, behind: orNull(count) }),
  ...Object.values<Check<Question<keyof AboutThemes>>>(themeQuestions),
);

export const isTold: Check<Told> = oneOf<Told>(
  record<Told<'work'>>({ kind: word('work'), folders: listOf(workFolder), recent: listOf(recentFile), again: orNull(count) }),
  record<Told<'models'>>({ kind: word('models'), models: listOf(record<Model>({ id: text, full: text, title: text, efforts: listOf(text) })) }),
  record<Told<'earlier'>>({ kind: word('earlier'), conversations: listOf(record<EarlierView>({ id: text, called: text, note: orNull(text), isNamed: yesOrNo, agoMs: count, isOpen: yesOrNo })) }),
  record<Told<'file'>>({ kind: word('file'), isThere: yesOrNo, file: orNull(textFile), picture: orNull(picture) }),
  record<Told<'folders'>>({ kind: word('folders'), folders: listOf(record<Listed>({ path: text, entries: listOf(entry), inAll: count, trouble: orNull(text) })) }),
  record<Told<'names'>>({ kind: word('names'), folders: listOf(record<Named>({ path: text, files: listOf(text) })) }),
  record<Told<'make'>>({ kind: word('make'), path: text }),
  record<Told<'rename'>>({ kind: word('rename'), path: text }),
  record<Told<'recycle'>>({ kind: word('recycle') }),
  record<Told<'before'>>({ kind: word('before'), text: orNull(text) }),
  record<Told<'commit'>>({ kind: word('commit'), files: listOf(record<CommittedFile>({ path: text, mark, was: orNull(text) })), inAll: count }),
  record<Told<'change'>>({ kind: word('change'), file: orNull(textFile), picture: orNull(picture), before: orNull(text) }),
  record<Told<'find'>>({ kind: word('find'), files: listOf(listOf(text)) }),
  record<{ readonly kind: 'cancel' | 'errand' | 'server' | 'sure' | 'tool' }>({ kind: word('cancel', 'errand', 'server', 'sure', 'tool') }),
  record<Told<'picture'>>({ kind: word('picture'), picture }),
  record<Told<'copy'>>({ kind: word('copy'), path: text }),
  record<Told<'elsewhere'>>({ kind: word('elsewhere') }),
  record<Told<'save'>>({ kind: word('save'), stamp: orNull(text), now: orNull(textFile) }),
  record<Told<'draft'>>({ kind: word('draft') }),
  record<Told<'drafts'>>({ kind: word('drafts'), drafts: listOf(isDraft) }),
  record<Told<'remark'>>({ kind: word('remark') }),
  record<Told<'workflow'>>({ kind: word('workflow'), path: text, text }),
  record<Told<'task'>>({ kind: word('task'), ...taskFields }),
  record<Told<'done'>>({ kind: word('done'), done: listOf(isDoneView), isMore: yesOrNo }),
  ...Object.values<Check<Told<keyof AboutThemes>>>(themeAnswers),
);
