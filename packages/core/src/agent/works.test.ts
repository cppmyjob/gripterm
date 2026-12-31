import { describe, expect, it } from 'vitest';
import { type Model, asWorks, canBeTold, choose, effortsWith, goneOnWith, modelCalled, worksInWords } from './works';

const BIG: Model = { id: 'big', full: 'maker-big-5', title: 'Big', efforts: ['low', 'high', 'max'] };
const WIDE: Model = { ...BIG, id: 'big[1m]', title: 'Big (1M)' };
const SMALL: Model = { id: 'small', full: 'maker-small-5', title: 'Small', efforts: ['low', 'high'] };
const PLAIN: Model = { id: 'plain', full: 'maker-plain-1', title: 'Plain', efforts: [] };
const MODELS = [BIG, WIDE, SMALL];
const nameOf = ({ id, full, title }: Model): object => ({ id, full, title });

describe('a model', () => {
  it.each(['small', 'SMALL ', 'maker-small-5', 'Small'])('is known by each of its names, also written "%s"', (name) => {
    expect(modelCalled(MODELS, name)).toBe(SMALL);
  });

  it('is the one with this short name, when two have the same long one', () => {
    expect([modelCalled(MODELS, 'big[1m]'), modelCalled(MODELS, 'maker-big-5'), modelCalled(MODELS, 'other')]).toStrictEqual([WIDE, BIG, undefined]);
  });

  it('brings its own efforts. Without one these are what all of them have, and with a strange one too', () => {
    expect([effortsWith(MODELS, 'big'), effortsWith(MODELS, null), effortsWith(MODELS, 'other'), effortsWith([...MODELS, PLAIN], null), effortsWith([], null)]).toStrictEqual([['low', 'high', 'max'], ['low', 'high'], ['low', 'high'], [], []]);
  });
});

describe('what an agent works with', () => {
  it('goes to another one by all its names. A model that is on no list has only this one', () => {
    expect(asWorks({ model: 'maker-small-5', effort: 'high' }, MODELS)).toStrictEqual({ model: nameOf(SMALL), effort: 'high' });
    expect(asWorks({ model: 'maker-old-3', effort: null }, MODELS)).toStrictEqual({ model: { id: 'maker-old-3', full: 'maker-old-3', title: 'maker-old-3' }, effort: null });
  });

  it.each(['--dangerous', 'two words', 'a"b', '', `a${'b'.repeat(100)}`])('is nobody told when it is no name: "%s"', (strange) => {
    expect(asWorks({ model: strange, effort: strange }, [])).toStrictEqual({ model: null, effort: null });
    const name = { id: strange, full: strange, title: strange };
    expect([canBeTold({ model: name, effort: null }), canBeTold({ model: null, effort: strange }), canBeTold({ model: null, effort: null }), canBeTold({ model: BIG, effort: 'low' })]).toStrictEqual([false, false, true, true]);
  });

  it('is said in a few words, and nothing is said of what nobody has chosen', () => {
    expect([worksInWords({ model: BIG, effort: 'high' }), worksInWords({ model: BIG, effort: null }), worksInWords({ model: null, effort: 'low' }), worksInWords({ model: null, effort: null })]).toStrictEqual(['Big, high', 'Big', 'low', '']);
  });
});

describe('what was chosen goes on', () => {
  const nothing = { model: null, effort: null };

  it('as it was, when nobody has worked with it yet, or the last turn was with the same', () => {
    const chosen = { model: WIDE, effort: 'max' };
    expect([goneOnWith(chosen, nothing, MODELS), goneOnWith(chosen, { model: 'maker-big-5', effort: 'max' }, MODELS)]).toStrictEqual([chosen, chosen]);
  });

  it('with what the person has changed there since: each of the two by itself', () => {
    const chosen = { model: BIG, effort: 'max' };
    expect(goneOnWith(chosen, { model: 'maker-small-5', effort: 'low' }, MODELS)).toStrictEqual({ model: nameOf(SMALL), effort: 'low' });
    expect(goneOnWith(chosen, { model: null, effort: 'low' }, MODELS)).toStrictEqual({ model: BIG, effort: 'low' });
  });

  it('by a name for people as soon as there is a list, when at first there was only what the agent writes down', () => {
    const nameless = { id: 'maker-small-5', full: 'maker-small-5', title: 'maker-small-5' };
    expect([goneOnWith({ model: nameless, effort: null }, nothing, MODELS), goneOnWith({ model: nameless, effort: null }, nothing, [])]).toStrictEqual([{ model: nameOf(SMALL), effort: null }, { model: nameless, effort: null }]);
  });

  it('and nobody has chosen what was left to the agent, whatever the last turn was with', () => {
    expect(goneOnWith({ model: null, effort: 'max' }, { model: 'maker-small-5', effort: 'low' }, MODELS)).toStrictEqual({ model: null, effort: 'low' });
    expect(goneOnWith({ model: BIG, effort: null }, { model: 'maker-small-5', effort: 'low' }, MODELS)).toStrictEqual({ model: nameOf(SMALL), effort: null });
  });
});

describe('what an agent names', () => {
  it.each([
    ['both', { model: 'BIG', effort: 'Max' }, { model: nameOf(BIG), effort: 'max' }],
    ['only a model, and the effort is not that of another one', { model: 'maker-big-5', effort: null }, { model: nameOf(BIG), effort: null }],
    ['only an effort, with the model it would work with anyway', { model: null, effort: 'high' }, { model: nameOf(SMALL), effort: 'high' }],
  ])('is found among what there is: %s', (_what, worked, works) => {
    expect(choose(MODELS, worked, nameOf(SMALL) as Model)).toStrictEqual(works);
  });

  it('is refused when it is not there, and the refusal says what is', () => {
    expect(choose(MODELS, { model: 'other', effort: 'high' }, null)).toStrictEqual({ refused: 'There is no model "other". There are: big, big[1m], small.' });
    expect(choose(MODELS, { model: 'small', effort: 'max' }, null)).toStrictEqual({ refused: 'There is no effort "max" for Small. There are: low, high.' });
    expect(choose(MODELS, { model: null, effort: 'max' }, null)).toStrictEqual({ refused: 'There is no effort "max" for its usual model. There are: low, high.' });
    expect(choose([PLAIN], { model: 'plain', effort: 'low' }, null)).toStrictEqual({ refused: 'Nobody can choose an effort for Plain.' });
  });
});
