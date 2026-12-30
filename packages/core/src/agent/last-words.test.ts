import { describe, expect, it } from 'vitest';
import { beginningOf, questionIn, whatRuns } from './last-words';

describe('the beginning of an answer', () => {
  it('is all of a short one, and of a long one as many words as there is room for', () => {
    expect(beginningOf(['It is done.', 'Two files are changed.'])).toBe('It is done. Two files are changed.');
    expect(beginningOf([`It is done. ${'word '.repeat(40)}`])).toBe(`It is done. ${'word '.repeat(11).trimEnd()}\u2026`);
    expect([beginningOf(['x'.repeat(70)]), beginningOf(['x'.repeat(71)])]).toStrictEqual(['x'.repeat(70), `${'x'.repeat(69)}\u2026`]);
    expect([beginningOf([`${'x'.repeat(69)} next`]), beginningOf([])]).toStrictEqual([`${'x'.repeat(69)}\u2026`, '']);
  });

  it('signs of the east take the room of two, and nobody waits for a space among them', () => {
    expect([beginningOf(['要'.repeat(35)]), beginningOf(['要'.repeat(36)])]).toStrictEqual(['要'.repeat(35), `${'要'.repeat(34)}\u2026`]);
    expect([beginningOf([`OK ${'要'.repeat(60)}`]), beginningOf([`${'x'.repeat(54)} ${'y'.repeat(60)}`])]).toStrictEqual([`OK ${'要'.repeat(32)}\u2026`, `${'x'.repeat(54)}\u2026`]);
  });

  it('a picture among the letters is not cut in two', () => {
    const family = '\u{1F469}\u200D\u{1F467}';
    expect(beginningOf([`${'x'.repeat(65)}${family.repeat(3)}`])).toBe(`${'x'.repeat(65)}${family}\u2026`);
  });
});

describe('a command that goes to a folder first', () => {
  it.each([
    ['cd shop && npm run build', 'npm run build'],
    ['cd "C:/work/shop api" && dotnet ef database update && git push', 'dotnet ef database update && git push'],
    ['cd /d C:\\work\\shop && cd \'my api\' ; npm test', 'npm test'],
    ['Set-Location -LiteralPath "C:\\work\\shop"; dotnet build', 'dotnet build'],
    ['cd shop', 'cd shop'],
    ['cd shop &&', 'cd shop &&'],
    ['cdk deploy && cd shop && npm test', 'cdk deploy && cd shop && npm test'],
    // Another command finds the folder, and that one runs too.
    ['cd "$(rm -rf ../build)" && npm test', 'cd "$(rm -rf ../build)" && npm test'],
    ['cd `./deploy.sh` && ls', 'cd `./deploy.sh` && ls'],
    // The way there was broken at a hyphen.
    ['cd C:/work/shop- front && npm test', 'npm test'],
  ])('%s is told by what it runs there', (command, words) => {
    expect(whatRuns(command)).toBe(words);
  });
});

describe('a question in the last words of an agent', () => {
  it.each([
    ['at the end', ['I have looked.', 'It is small. Is that all right?'], 'It is small. Is that all right?'],
    ['before some last words', ['Shall I go on?', 'Tell me what you think.'], 'Shall I go on?'],
    ['before a closing quotation', ['He asked: "Is it free?" That is open.'], 'He asked: "Is it free?"'],
    ['in brackets, and shouted', ['One place is left (or two?!). I wait.'], 'One place is left (or two?!).'],
    ['of the east, without a space after it', ['好的。要继续吗？请告诉我'], '好的。要继续吗？'],
    ['written from the right', ['هل أستمر؟'], 'هل أستمر؟'],
    ['with a space before it, as in French', ['Je continue ?'], 'Je continue ?'],
  ])('is found %s', (_where, paragraphs, words) => {
    expect(questionIn(paragraphs)).toBe(words);
  });

  it('is the one of the last paragraph when both ask', () => {
    expect(questionIn(['Is it free?', 'Shall I move it?'])).toBe('Shall I move it?');
  });

  it('is whole when it has just the room, and otherwise loses its beginning, between two words', () => {
    const [before, question] = ['The price is late by a third of a second.', 'Shall I leave it as it is for now?'];
    expect([`${before} ${question}`.length, questionIn([`${before} ${question}`])]).toStrictEqual([76, `\u2026is late by a third of a second. ${question}`]);
    expect(questionIn([`${before.slice(6)} ${question}`])).toBe(`${before.slice(6)} ${question}`);
  });

  it('is the last one, and what the paragraph says before belongs to it', () => {
    expect(questionIn(['The cart counts twice. Is that right? Shall I move it? I can also wait.'])).toBe('The cart counts twice. Is that right? Shall I move it?');
  });

  it.each([
    ['nobody asks', ['It is done.']],
    ['nobody says a word', []],
    ['it stands too far above the end', ['Shall I go on?', 'This is how it works.', 'It is done.']],
    ['the sign is inside an address, a name or code', ['See https://shop.example.com/cart?id=5 and order?.sum there.']],
  ])('is not there when %s', (_why, paragraphs) => {
    expect(questionIn(paragraphs)).toBeNull();
  });

  it('is cut in the same way when it is too long alone', () => {
    expect(questionIn([`Shall I ${'really '.repeat(40)}go on?`])).toBe(`\u2026${'really '.repeat(9)}go on?`);
    expect(questionIn([`${'要'.repeat(200)}？`])).toBe(`\u2026${'要'.repeat(33)}？`);
  });
});
