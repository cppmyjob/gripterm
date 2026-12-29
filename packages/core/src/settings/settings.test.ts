import { describe, expect, it } from 'vitest';
import { type DIALS, USUAL_SETTINGS, type Way, turned } from './settings';

it('until somebody touches them the text of a terminal has 14 pixels, everything else its full size, the files are out of sight, and Markdown opens as a text', () => {
  expect(USUAL_SETTINGS).toStrictEqual({ terminalText: 14, rest: 100, files: { open: false, width: 620 }, markdown: 'text' });
});

describe('one step', () => {
  it.each<[string, keyof typeof DIALS, number, Way, number]>([
    ['makes the text of a terminal larger by a pixel', 'terminalText', 14, 'up', 15],
    ['or smaller by one', 'terminalText', 14, 'down', 13],
    ['but not smaller than anybody can read', 'terminalText', 10, 'down', 10],
    ['and not larger than a screen can take', 'terminalText', 32, 'up', 32],
    ['makes everything else larger by a tenth', 'rest', 100, 'up', 110],
    ['or smaller by one tenth', 'rest', 100, 'down', 90],
    ['with a floor', 'rest', 80, 'down', 80],
    ['and a ceiling', 'rest', 200, 'up', 200],
    ['from a number somebody wrote by hand, and the ceiling still holds', 'rest', 195, 'up', 200],
  ])('%s', (_what, name, from, way, to) => {
    expect(turned({ ...USUAL_SETTINGS, [name]: from }, name, way)).toStrictEqual({ ...USUAL_SETTINGS, [name]: to });
  });
});
