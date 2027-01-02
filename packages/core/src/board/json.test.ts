import { describe, expect, it } from 'vitest';
import { readJson, wrongOf } from './json';

const valueOf = (text: string): unknown => { const read = readJson(text); return 'wrong' in read ? read.wrong : read.value; };
const wrong = (why: string, line: number): unknown => ({ why, line });

describe('a text in JSON', () => {
  it.each(['{"a":[1,-2.5,1e3,{"b":null}],"c":"\\u0041\\n\\"","d":true,"e":false,"f":{},"g":[]}', ' [ ] ', '"words"', '0'])('says the same as for everybody else: %s', (text) => {
    expect(valueOf(text)).toStrictEqual(JSON.parse(text));
  });

  it('a field may have the name of something every object has', () => {
    expect(Object.keys(valueOf('{"__proto__":{"a":1},"b":2}') as object)).toStrictEqual(['__proto__', 'b']);
  });

  it('the sign that Windows puts at the beginning of a file is no mistake', () => {
    expect(valueOf('\uFEFF{"a":1}')).toStrictEqual({ a: 1 });
  });

  it('says where everything stands', () => {
    const read = readJson('{\r\n  "a": 1,\r\n  "list": [\r\n    "x",\r\n    { "b":\r\n      2 }\r\n  ]\r\n}');
    if ('wrong' in read) throw new Error(read.wrong.why);
    const list = read.inside.get('list');
    expect([read.line, read.inside.get('a')?.line, list?.line, list?.inside.get('0')?.line, list?.inside.get('1')?.inside.get('b')?.line]).toStrictEqual([1, 2, 3, 4, 6]);
  });
});

describe('a text as it is written in the settings of some programs', () => {
  const lenient = (text: string): unknown => { const read = readJson(text, { isLenient: true }); return 'wrong' in read ? read.wrong : read.value; };

  it('has comments in it, and a comma before a bracket or behind the last one', () => {
    expect(lenient('// mine\n{ /* one\n two */ "a": [1, 2,], // three\n "b": "// no comment", },\n')).toStrictEqual({ a: [1, 2], b: '// no comment' });
  });

  it('has its mistakes all the same, in the lines where they are', () => {
    expect([lenient('{\n// one\n"a": 1\n"b": 2}'), lenient('{},\n{}'), lenient('{"a": 1,, "b": 2}')]).toStrictEqual([wrong('A comma is missing before this, or a bracket is.', 4), wrong('Something stands behind the last bracket.', 2), wrong('The name of a field has to stand in quotation marks.', 1)]);
  });
});

describe('a mistake is told with its line', () => {
  it('and one of this program costs the text and nothing else', () => {
    expect(wrongOf(new TypeError('x is not there'))).toStrictEqual({ why: 'TypeError: x is not there', line: null });
  });

  it.each<[string, string, unknown]>([
    ['a comma too many', '{\n  "a": 1,\n}', wrong('There is a comma too many before the bracket.', 2)],
    ['a comma too many in a list', '[\n  1,\n\n\n]', wrong('There is a comma too many before the bracket.', 2)],
    ['a comma that is missing', '{\n  "a": 1\n  "b": 2\n}', wrong('A comma is missing before this, or a bracket is.', 3)],
    ['the wrong bracket', '[\n  1\n}', wrong('A comma is missing before this, or a bracket is.', 3)],
    ['a text that breaks off', '{\n  "stages": [\n    { "name": "Plan" },\n\n\n', wrong('It breaks off here: a bracket is still open.', 3)],
    ['one that breaks off behind a value', '{\n  "a": 1\n', wrong('It breaks off here: a bracket is still open.', 2)],
    ['one that breaks off behind a name', '{\n  "a"', wrong('It breaks off here: a bracket is still open.', 2)],
    ['one that breaks off before a value', '{\n  "a":', wrong('It breaks off here: a bracket is still open.', 2)],
    ['one that breaks off before a name', '{\n', wrong('It breaks off here: a bracket is still open.', 1)],
    ['nothing at all', '', wrong('It breaks off here: a bracket is still open.', 1)],
    ['words without their end', '{\n  "a": "Plan\n}', wrong('A quotation mark is missing at the end of these words.', 2)],
    ['words without quotation marks', '{\n  "a": Plan\n}', wrong('Words have to stand in quotation marks, and something else than words is a number, true or false.', 2)],
    ['a word that nobody knows', '{\n  "a": TRUE\n}', wrong('Words have to stand in quotation marks, and something else than words is a number, true or false.', 2)],
    ['a name without them', '{\n  a: 1\n}', wrong('The name of a field has to stand in quotation marks.', 2)],
    ['a name without a colon', '{\n  "a" 1\n}', wrong('A colon is missing after the name of the field.', 2)],
    ['a sign that cannot stand there', '{\n\n  "a": "\\x"\n}', wrong('These words have a sign that cannot stand in them.', 3)],
    ['something behind the end', '{}\n\n}', wrong('Something stands behind the last bracket.', 3)],
    ['a field that is there twice', '{\n  "a": 1,\n  "a": 2\n}', wrong('"a" is there twice.', 3)],
    ['a comment', '{\n  // the first\n  "a": 1\n}', wrong('A comment cannot stand in this file.', 2)],
    ['a comment behind something', '{\n  "a": 1 // the first\n}', wrong('A comment cannot stand in this file.', 2)],
    ['far too many brackets', '['.repeat(60), wrong('It goes too deep.', 1)],
  ])('%s', (_what, text, said) => {
    expect(valueOf(text)).toStrictEqual(said);
  });
});
