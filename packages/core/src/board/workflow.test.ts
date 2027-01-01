import { describe, expect, it } from 'vitest';
import { type Workflow, asFile, workflowIn } from './workflow';

const read = (text: string): Workflow => { const one = workflowIn(text, 'shop'); if ('wrong' in one) throw new Error(`${one.wrong.line}: ${one.wrong.why}`); return one.workflow; };
const why = (text: string): unknown => { const one = workflowIn(text, 'shop'); return 'wrong' in one ? [one.wrong.line, one.wrong.why] : null; };
const file = (over: object): string => JSON.stringify({ version: 1, name: 'Shop', stages: [{ id: 'plan', name: 'Plan' }], ...over });

const SHOP = `{
  "version": 1,
  "name": "Shop",
  "agentsMove": false,
  "people": ["PM", "Lead"],
  "widths": { "stages": 180, "PM": 150.4 },
  "ours": { "team": 7 },
  "stages": [
    { "id": "review", "name": "Code review", "say": "/review-code", "tooOften": 4, "with": { "Lead": "reviews it too", "PM": "" } },
    { "id": "fixes", "name": "Fixes", "optional": true, "backTo": "review", "colour": "red" },
    { "id": "test", "name": "Test", "askMe": true },
    "PR"
  ]
}`;

describe('the file of a workflow', () => {
  it('says what the stages are and who takes part. What it leaves out is as usual', () => {
    const usual = { say: '', optional: false, backTo: null, tooOften: null, askMe: false, with: {}, more: {} };
    expect(read(SHOP)).toStrictEqual({
      name: 'Shop', agentsMove: false, people: ['PM', 'Lead'], widths: { stages: 180, PM: 150 }, more: { ours: { team: 7 } },
      stages: [
        { ...usual, id: 'review', name: 'Code review', say: '/review-code', tooOften: 4, with: { Lead: 'reviews it too', PM: '' } },
        { ...usual, id: 'fixes', name: 'Fixes', optional: true, backTo: 'review', more: { colour: 'red' } },
        { ...usual, id: 'test', name: 'Test', askMe: true },
        { ...usual, id: 'pr', name: 'PR' },
      ],
    });
  });

  it('is called as its file when it has no name, and lets agents move their terminals when it does not say so', () => {
    expect(read('{"stages":["Plan"],"people":null}')).toMatchObject({ name: 'shop', agentsMove: true, people: [], widths: {} });
  });

  it('written down and read again it is the same, with all that nobody here knows', () => {
    const before = read(SHOP);
    expect(read(asFile(before))).toStrictEqual(before);
    expect(JSON.parse(asFile(read('{"stages":["Plan"]}')))).toStrictEqual({ version: 1, name: 'shop', agentsMove: true, stages: [{ id: 'plan', name: 'Plan' }] });
  });

  it('a stage without a number is known by its name, wherever it stands, and never by the number of another one', () => {
    const ids = (...stages: readonly unknown[]): readonly string[] => read(JSON.stringify({ stages })).stages.map(({ id }) => id);
    expect([ids({ name: 'Code Review' }, 'C++', 'C'), ids('C', { name: 'code review' }, 'C++')]).toStrictEqual([['code review', 'c++', 'c'], ['c', 'code review', 'c++']]);
    expect(ids({ id: 'Test', name: 'Try' }, { id: 'test 2', name: 'Again' }, 'Test')).toStrictEqual(['Test', 'test 2', 'test 3']);
    // The number it would get is that of another one, which has none of its own either.
    expect(ids({ id: 'Test', name: 'Try' }, 'Test 2', 'Test')).toStrictEqual(['Test', 'test 2', 'test 3']);
    expect(ids('E\u0301t\u00E9')).toStrictEqual(['\u00E9t\u00E9']);
  });

  it('whoever is named with other large letters is the same one: the stage it goes back to, and those who take part', () => {
    const { stages } = read('{ "people": ["Lead"], "stages": ["Review", { "name": "Fixes", "backTo": "Review", "with": { "lead": "reviews it", "somebody": "" } }, { "name": "Test", "backTo": "Gone" }] }');
    expect(stages.map(({ id, backTo, with: whom }) => [id, backTo, whom])).toStrictEqual([['review', null, {}], ['fixes', 'review', { Lead: 'reviews it', somebody: '' }], ['test', 'Gone', {}]]);
  });

  it('signs that nobody sees are left out of the names', () => {
    expect(read(file({ name: ' Sh\u200Bop\u0007 ', people: ['P\u00ADM'], stages: [{ name: 'Pl\u200Ban', say: ' /go\u200B now ' }] }))).toMatchObject({ name: 'Shop', people: ['PM'], stages: [{ name: 'Plan', say: '/go now' }] });
  });
});

describe('a file nobody can take as it is says why, and in which line', () => {
  it.each<[string, string, number, string]>([
    ['a comma too many', '{\n  "stages": ["Plan",\n  ]\n}', 2, 'There is a comma too many before the bracket.'],
    ['two lists of stages', '{\n"stages": ["Plan"],\n"stages": ["Code"]\n}', 3, '"stages" is there twice.'],
    ['only a list', '["Plan"]', 1, 'A workflow has to be something in curly brackets, with a list called "stages" in it.'],
    ['no stages', '{\n"name": "Shop"\n}', 1, 'There is no stage in "stages".'],
    ['an empty list of them', '{\n"stages": []\n}', 2, 'There is no stage in "stages".'],
    ['stages that are no list', '{\n"stages": "Plan"\n}', 2, '"stages" has to be a list in square brackets.'],
    ['a stage that is a number', '{"stages": [\n"Plan",\n7]}', 3, 'A stage has to be a name in quotation marks, or something in curly brackets.'],
    ['a stage without a name', '{"stages": [\n{ "id": "a" }]}', 2, 'The name of a stage is missing.'],
    ['two stages of one name', '{"stages": [\n"Plan",\n"plan"]}', 3, 'Two stages are called "plan".'],
    ['two stages with one number', '{"stages": [\n{ "id": "a", "name": "A" },\n{ "id": "A", "name": "B" }]}', 3, 'Two stages have the id "A".'],
    ['a name of many lines', '{"stages": [\n"Plan\\nCode"]}', 2, 'The name of a stage has to be one line.'],
    ['a name that is too long', `{"stages": [\n"${'x'.repeat(49)}"]}`, 2, 'The name of a stage has at most 48 signs.'],
    ['words that are too long', `{"stages": [\n{ "name": "A",\n"say": "${'x'.repeat(501)}" }]}`, 3, 'What an agent is told has at most 500 signs.'],
    ['words of 300 pictures, for in a line that is sent each counts twice', `{"stages": [\n{ "name": "A", "say": "${'\u{1F600}'.repeat(300)}" }]}`, 2, 'What an agent is told has at most 500 signs.'],
    ['words that turn round what one reads', '{"stages": [\n{ "name": "A", "say": "a\u202Eb" }]}', 2, 'These words hold hidden signs that change their order on the screen. Write them without these signs.'],
    ['yes in words', '{"stages": [\n{ "name": "A", "optional": "yes" }]}', 2, '"optional" has to be true or false.'],
    ['once is not often', '{"stages": [\n{ "name": "A", "tooOften": 1 }]}', 2, '"tooOften" has to be a number from 2 to 99.'],
    ['a list of those who take part at a stage', '{"stages": [\n{ "name": "A", "with": ["PM"] }]}', 2, '"with" has to be something in curly brackets.'],
    ['a name in it that nobody has', '{"stages": [\n{ "name": "A", "with": { "": "x" } }]}', 2, 'The name of somebody who takes part is missing.'],
    ['a number for what somebody does', '{"stages": [\n{ "name": "A", "with": { "PM": 7 } }]}', 2, 'What somebody does at a stage has to be words in quotation marks.'],
    ['somebody without a name', '{"stages": ["A"],\n"people": ["PM",\n7]}', 3, 'The name of somebody who takes part is missing.'],
    ['somebody who is there twice', '{"stages": ["A"],\n"people": ["PM",\n"pm"]}', 3, '"pm" is there twice.'],
    ['a width in words', '{"stages": ["A"],\n"widths": { "PM": "wide" }}', 2, 'How wide a column is has to be a number from 1 to 10000.'],
    ['a width no screen has', '{"stages": ["A"],\n"widths": { "PM": 1e300 }}', 2, 'How wide a column is has to be a number from 1 to 10000.'],
    ['somebody who is there twice at a stage', '{"stages": [\n{ "name": "A", "with": { "PM": "x",\n" pm": "y" } }]}', 3, '"pm" is there twice.'],
    ['a file of tomorrow', '{"stages": ["A"],\n"version": 2}', 2, '"version" has to be 1, or the file is from a newer Gripterm.'],
  ])('%s', (_what, text, line, words) => {
    expect(why(text)).toStrictEqual([line, words]);
  });

  it('an empty file says so, and has no line for that', () => {
    expect([why(''), why('\uFEFF \n')]).toStrictEqual([[null, 'This file is empty.'], [null, 'This file is empty.']]);
  });

  it('a long name of a file is no mistake of the person', () => {
    expect(workflowIn('{"stages":["Plan"]}', 'x'.repeat(60))).toMatchObject({ workflow: { name: 'x'.repeat(48) } });
  });

  it('whoever does something at a stage takes part, also when nobody has written them into the list. There are at most 12 of them together', () => {
    const stages = [{ name: 'Plan', with: { pm: 'answers', Ann: '' } }, { name: 'Code', with: { ann: 'helps' } }];
    expect(read(file({ people: ['PM', 'QA'], stages }))).toMatchObject({ people: ['PM', 'QA', 'Ann'], stages: [{ with: { PM: 'answers', Ann: '' } }, { with: { Ann: 'helps' } }] });
    const crowd = (count: number): readonly string[] => Array.from({ length: count }, (_, place) => `n${place}`);
    expect([11, 12].map((count) => why(file({ people: crowd(count), stages })))).toStrictEqual([[1, 'At most 12 people take part.'], [1, 'At most 12 people take part.']]);
    expect([9, 10].map((count) => why(file({ people: crowd(count), stages })))).toStrictEqual([null, null]);
  });

  it('24 stages and 12 people are the most', () => {
    const many = (count: number): readonly string[] => Array.from({ length: count }, (_, place) => `n${place}`);
    expect([24, 25].map((count) => why(file({ stages: many(count) })))).toStrictEqual([null, [1, 'There are at most 24 stages.']]);
    expect([12, 13].map((count) => why(file({ people: many(count) })))).toStrictEqual([null, [1, 'At most 12 people take part.']]);
  });
});
