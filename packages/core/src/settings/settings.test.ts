import { describe, expect, it } from 'vitest';
import { type Begun, type DIALS, USUAL_SETTINGS, type Way, begunAt, turned, withBegun } from './settings';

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

describe('with whom the person works at a stage', () => {
  const [REVIEW, PLAN]: readonly [Begun, Begun] = [{ workflow: 'shop', stage: 'review', agent: 'second', effort: 'high' }, { workflow: 'shop', stage: 'plan', agent: 'first' }];

  it('is what they have begun there with the last time, however the stage is written', () => {
    const settings = [REVIEW, PLAN, { ...PLAN, agent: 'second' }].reduce(withBegun, USUAL_SETTINGS);
    expect(settings.begins).toStrictEqual([{ ...PLAN, agent: 'second' }, REVIEW]);
    expect([begunAt(settings, { workflow: 'SHOP', stage: 'Review' }), begunAt(settings, { workflow: 'shop', stage: 'code' }), begunAt(USUAL_SETTINGS, PLAN)]).toStrictEqual([REVIEW, undefined, undefined]);
  });

  it('is known of two hundred stages and no more', () => {
    const all = Array.from({ length: 201 }, (_, number): Begun => ({ ...PLAN, stage: `${number}` })).reduce(withBegun, USUAL_SETTINGS);
    expect([all.begins?.length, all.begins?.[0]?.stage, all.begins?.at(-1)?.stage]).toStrictEqual([200, '200', '1']);
  });
});
