import type { Deed } from '@gripterm/core';
import { expect, it } from 'vitest';
import { deskLetter, readPageLetter, readProgramLetter, writeLetter } from './letters';
import { isRemarkedFile } from './remarks';

const HERE = { machine: 'home', number: 1 };
const REMARK = { id: 1, from: 3, to: 4, lines: ['The price comes', 'from the browser.'], quote: 'comes from', skips: 0, words: 'Why?' };
const FILE = { path: 'C:\\shop\\plan.md', remarks: [REMARK] };
const SENT = { path: FILE.path, ids: [1], words: 'Look at this.' };

it('what the person has noted in their files arrives as it was written, and a message that has some of it says which', () => {
  const letter = { kind: 'remarks', files: [FILE, { ...FILE, path: 'C:\\shop\\a.ts' }] } as const;
  const deed: Deed = { kind: 'put', terminal: HERE, text: 'Look at this.\n\n1. Lines 3-4:', send: true, waits: 'remarks', remarks: SENT };
  expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
  expect(readPageLetter(writeLetter({ kind: 'command', id: 'a1', deed }))).toStrictEqual({ ok: true, letter: { kind: 'command', id: 'a1', deed } });
  expect([FILE, { ...FILE, remarks: [{ ...REMARK, lines: 'The price' }] }, { remarks: [] }].map(isRemarkedFile)).toStrictEqual([true, false, false]);
});

it('a message that waits for its agent says which remarks it has, and one without any says nothing of them', () => {
  const one = { address: HERE, name: 'x', agent: 'a', folder: '/', state: { kind: 'working' }, since: 1, conversation: null } as const;
  const terminals = [{ text: 'Look at this.', of: 'remarks' as const, remarks: SENT }, { text: 'Go on.', of: 'file' as const }].map((toSend, place) => ({ ...one, address: { ...HERE, number: place + 1 }, toSend }));
  const letter = deskLetter({ machine: { id: 'home', name: 'Home' }, nextNumber: 5, terminals }, { now: 1, folder: '/', agents: [], system: 'windows', version: { number: '0.1.0', commit: 'abc1234' }, windowsBuild: null });
  expect(letter.terminals.map(({ toSend }) => toSend)).toStrictEqual([{ words: 'Look at this.', of: 'remarks', waitsFor: 'its-turn', remarks: SENT }, { words: 'Go on.', of: 'file', waitsFor: 'its-turn' }]);
  expect(readProgramLetter(writeLetter(letter))).toStrictEqual({ ok: true, letter });
});
