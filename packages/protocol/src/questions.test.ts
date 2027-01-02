import { describe, expect, it } from 'vitest';
import { type PageLetter, type ProgramLetter, readPageLetter, readProgramLetter, writeLetter } from './letters';
import type { History } from './history';
import type { Question, Told } from './questions';

const LETTERS = { name: 'utf-8', marked: false } as const;
const DRAFT = { path: 'C:\\shop\\a.ts', text: 'b\n', stamp: '1', letters: LETTERS } as const;
const FILE = { path: 'C:\\shop\\a.ts', text: 'a\n', stamp: '1', letters: LETTERS, guessed: false, locked: null } as const;
const PICTURE = { type: 'image/png', data: 'AAAA', stamp: '2' } as const;

const HERE = { machine: 'home', number: 1 };
const REMARK = { id: 1, from: 3, to: 4, lines: ['a', 'b'], quote: 'a b', skips: 0, words: 'Why?' } as const;
const QUESTIONS: readonly Question[] = [
  { kind: 'work', terminal: HERE, anew: true, touched: null, opened: [] },
  { kind: 'work', terminal: HERE, anew: false, touched: 'C:\\shop\\a.ts', opened: ['C:\\shop\\vendor'], commits: true },
  { kind: 'earlier', agent: 'first', folder: 'C:\\shop' },
  { kind: 'models', agent: 'first' },
  { kind: 'folders', paths: ['C:\\shop'] },
  { kind: 'names', folders: ['C:\\shop'] },
  { kind: 'make', folder: 'C:\\shop', name: 'docs/a.md', what: 'file' },
  { kind: 'rename', path: 'C:\\shop\\a.ts', name: 'b.ts' },
  { kind: 'recycle', path: 'C:\\shop\\a.ts' },
  { kind: 'file', path: 'C:\\shop\\a.ts', known: null, letters: null },
  { kind: 'file', path: 'C:\\shop\\a.ts', known: '1', letters: 'koi8-r' },
  { kind: 'before', path: 'C:\\shop\\a.ts', letters: null },
  { kind: 'commit', folder: 'C:\\shop', id: '1a2b' },
  { kind: 'change', folder: 'C:\\shop', id: '1a2b', path: 'C:\\shop\\a.ts', was: null },
  { kind: 'change', folder: 'C:\\shop', id: '1a2b', path: 'C:\\shop\\a.ts', was: 'C:\\shop\\b.ts' },
  { kind: 'errand', folder: 'C:\\shop', what: 'push', branch: 'main', head: '1a2b', servers: ['origin'], theirs: '0f0f' },
  { kind: 'errand', folder: 'C:\\shop', what: 'check', branch: 'main', head: null, servers: ['origin', 'mine'], theirs: null },
  { kind: 'errand', folder: 'C:\\shop', what: 'pull', branch: 'main', head: '1a2b', servers: ['origin'], theirs: null },
  { kind: 'sure', folder: 'C:\\shop' },
  { kind: 'cancel', folder: 'C:\\shop' },
  { kind: 'server', folder: 'C:\\shop', branch: 'main', way: 'push', server: 'mine' },
  { kind: 'tool', folder: 'C:\\shop' },
  { kind: 'find', terminal: HERE, document: null, words: ['a.ts', 'b.ts'], everywhere: true },
  { kind: 'find', terminal: HERE, document: 'C:\\shop\\a.md', words: [], everywhere: false },
  { kind: 'picture', document: 'C:\\shop\\a.md', address: 'img/a.png' },
  { kind: 'elsewhere', what: 'editor', path: 'C:\\shop\\a.ts', line: 7 },
  { kind: 'elsewhere', what: 'browser', path: 'https://example.com', line: null },
  { kind: 'save', ...DRAFT },
  { kind: 'save', ...DRAFT, stamp: null },
  { kind: 'draft', path: 'C:\\shop\\a.ts', draft: DRAFT },
  { kind: 'draft', path: 'C:\\shop\\a.ts', draft: null },
  { kind: 'remark', path: 'C:\\shop\\a.ts', remarks: [REMARK] },
  { kind: 'remark', path: 'C:\\shop\\a.ts', remarks: [] },
  { kind: 'drafts' },
  { kind: 'workflow', id: 'shop' },
  { kind: 'task', number: 7 },
  { kind: 'done', workflow: 'shop', behind: null },
  { kind: 'done', workflow: 'shop', behind: 7 },
  { kind: 'theme', theme: { kind: 'ready', id: 'day' } },
  { kind: 'add-theme', text: '{}', called: 'evening' },
  { kind: 'add-theme', text: '{}', called: 'evening', when: 'beside' },
  { kind: 'change-theme', id: 'evening', text: '{}' },
  { kind: 'drop-theme', id: 'evening' },
  { kind: 'give-away', what: { kind: 'own', id: 'evening' } },
  { kind: 'give-away', what: { kind: 'workflow', id: 'shop' } },
];
const COMMIT = { id: '1a2b', title: 'Change the limit', author: 'Ann', agoMs: 60_000 } as const;
const HISTORY: History = {
  branch: 'fix/limit', servers: ['origin', 'mine'], push: { server: 'mine', isThere: false, saidAgoMs: null }, pull: { server: 'origin', isThere: true, head: '0f0f', saidAgoMs: 7 },
  unsent: { commits: [COMMIT], inAll: 3 }, elsewhere: 200, coming: { commits: [], inAll: 0 }, sent: [COMMIT],
};
const NO_COMMITS: History = { branch: 'fix', servers: [], push: { server: 'https://example.com/fork.git', isThere: null, saidAgoMs: null }, pull: null, unsent: { commits: [], inAll: 0 }, elsewhere: 0, coming: { commits: [], inAll: 0 }, sent: [] };
const ANSWERS: readonly Told[] = [
  {
    kind: 'work', again: 5000,
    folders: [
      { path: 'C:\\shop', why: 'own', keeper: 'git', head: '1a2b', changed: [{ path: 'C:\\shop\\a.ts', mark: 'new' }], changedInAll: 7, history: HISTORY, tool: 'TortoiseGit', trouble: null },
      { path: 'C:\\new', why: 'added', keeper: 'git', head: null, changed: [], changedInAll: 0, history: NO_COMMITS, tool: null, trouble: null },
      { path: 'C:\\old', why: 'added', keeper: 'svn', head: null, changed: [], changedInAll: 0, history: null, tool: null, trouble: 'It is gone.' },
    ],
    recent: [{ path: 'C:\\shop\\a.ts', agoMs: 10, mark: 'added', lines: { more: 1, fewer: 0 }, boxes: null }, { path: 'C:\\plan.md', agoMs: 0, mark: null, lines: null, boxes: { ticked: 1, all: 2 } }],
  },
  { kind: 'work', folders: [], recent: [], again: null },
  { kind: 'models', models: [{ id: 'big', full: 'maker-big-5', title: 'Big', efforts: ['low', 'high'] }] },
  { kind: 'earlier', conversations: [{ id: 'c1', called: 'main talk', note: 'waits for Ben', isNamed: true, agoMs: 60_000, isOpen: true }, { id: 'c2', called: 'look at the prices', note: null, isNamed: false, agoMs: 0, isOpen: false }] },
  { kind: 'folders', folders: [{ path: 'C:\\shop', entries: [{ name: 'src', isFolder: true, isIgnored: false, isRepository: false }], inAll: 1, trouble: null }] },
  { kind: 'names', folders: [{ path: 'C:\\shop', files: ['src/a.ts'] }] },
  { kind: 'make', path: 'C:\\shop\\docs\\a.md' },
  { kind: 'rename', path: 'C:\\shop\\b.ts' },
  { kind: 'recycle' },
  { kind: 'file', isThere: true, file: FILE, picture: null },
  { kind: 'file', isThere: true, file: null, picture: PICTURE },
  { kind: 'file', isThere: false, file: null, picture: null },
  { kind: 'before', text: 'a\n' },
  { kind: 'before', text: null },
  { kind: 'commit', files: [{ path: 'C:\\shop\\a.ts', mark: 'moved', was: 'C:\\shop\\b.ts' }, { path: 'C:\\shop\\c.ts', mark: 'gone', was: null }], inAll: 9 },
  { kind: 'change', file: FILE, picture: null, before: 'b\n' },
  { kind: 'change', file: null, picture: PICTURE, before: null },
  { kind: 'errand' },
  { kind: 'cancel' },
  { kind: 'server' },
  { kind: 'tool' },
  { kind: 'find', files: [['C:\\shop\\a.ts'], [], ['C:\\shop\\b.ts', 'C:\\api\\b.ts']] },
  { kind: 'picture', picture: PICTURE },
  { kind: 'elsewhere' },
  { kind: 'save', stamp: '3', now: null },
  { kind: 'save', stamp: null, now: FILE },
  { kind: 'draft' },
  { kind: 'remark' },
  { kind: 'drafts', drafts: [DRAFT] },
  { kind: 'task', name: 'SHOP-9', agent: 'first', folder: '/work', works: null, words: null },
  { kind: 'task', name: 'SHOP-9', agent: 'first', folder: '/work', works: { model: { id: 'big', full: 'maker-big-5', title: 'Big' }, effort: null }, words: 'look at it' },
  { kind: 'done', done: [{ address: { machine: 'home', number: 7 }, name: 'the cart', agoMs: 5000, stages: [{ name: 'Plan', ms: 60_000, times: 2 }] }], isMore: true },
  { kind: 'theme', path: null, text: '{}' },
  { kind: 'add-theme', id: 'evening', taken: null },
  { kind: 'add-theme', id: null, taken: 'My evening' },
  { kind: 'change-theme' },
  { kind: 'drop-theme' },
  { kind: 'give-away', path: 'C:\\mine\\evening.json' },
  { kind: 'give-away', path: null },
];

describe('questions about files', () => {
  it.each(QUESTIONS)('a question comes through as it was asked: %o', (question) => {
    const letter: PageLetter = { kind: 'question', id: '1', question };
    expect(readPageLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  });

  it.each(ANSWERS)('so does an answer: %o', (told) => {
    const letter: ProgramLetter = { kind: 'told', id: '1', refused: null, told };
    expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  });

  it('there may be a reason instead of an answer', () => {
    const letter: ProgramLetter = { kind: 'told', id: '1', refused: 'This is a folder.', told: null };
    expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  });

  it('a file is one of the last commits or it is not, and an answer that says something else is not taken', () => {
    const taken = (committed: boolean): boolean => readProgramLetter(JSON.stringify({ v: 1, kind: 'told', id: '1', refused: null, told: { kind: 'work', folders: [], recent: [{ path: 'a', agoMs: 1, mark: null, lines: null, boxes: null, committed }], again: null } })).ok;
    expect([taken(true), taken(false)]).toStrictEqual([true, false]);
  });

  it.each([
    ['nobody knows what it asks', { kind: 'everything' }, { kind: 'drafts' }],
    ['it does not say which file', { kind: 'file', known: null, letters: null }, { kind: 'file', path: 'a', known: null, letters: null }],
    ['there are no such letters', { kind: 'file', path: 'a', known: null, letters: 'runes' }, { kind: 'file', path: 'a', known: null, letters: 'koi8-r' }],
    ['a remark without its lines', { kind: 'remark', path: 'a', remarks: [{ ...REMARK, lines: undefined }] }, { kind: 'remark', path: 'a', remarks: [REMARK] }],
    ['nobody knows what becomes of a name that is taken', { kind: 'add-theme', text: '{}', called: 'x', when: 'perhaps' }, { kind: 'add-theme', text: '{}', called: 'x', when: 'replace' }],
    ['it is none of what the person can give away', { kind: 'give-away', what: { kind: 'terminal', id: '7' } }, { kind: 'give-away', what: { kind: 'ready', id: 'day' } }],
    ['a draft without its text', { kind: 'draft', path: 'a', draft: { path: 'a', stamp: null, letters: LETTERS } }, { kind: 'draft', path: 'a', draft: { path: 'a', text: '', stamp: null, letters: LETTERS, insists: true } }],
    ['nobody insists in a half-hearted way', { kind: 'save', path: 'a', text: '', stamp: null, letters: LETTERS, insists: false }, { kind: 'save', path: 'a', text: '', stamp: null, letters: { ...LETTERS, ends: '\r\n' } }],
  ])('a question is not taken when %s, and is when it says that rightly', (_when, wrong, right) => {
    const taken = (question: object): boolean => readPageLetter(JSON.stringify({ v: 1, kind: 'question', id: '1', question })).ok;
    expect([taken(wrong), taken(right)]).toStrictEqual([false, true]);
  });
});
