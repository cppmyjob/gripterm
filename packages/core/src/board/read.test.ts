import { describe, expect, it } from 'vitest';
import { asFile, workflowIn } from './workflow';
import { readWorkflow } from './read';

/** What is read, in one line for each stage: its name, ? when it may be left out, what is said, where it goes back to, who takes part, and its line. */
function reads(text: string, called = 'notes'): readonly unknown[] {
  const read = readWorkflow(text, called);
  if ('wrong' in read) return [read.wrong.why, read.wrong.line];
  const { by, workflow: { name, people, stages }, lines, left } = read;
  return [by, name, people.join(' '), stages.map((one, place) => [
    `${one.name}${one.optional ? '?' : ''}`, one.say, one.backTo === null ? '' : `<${one.backTo}`, Object.entries(one.with).map(([who, does]) => (does === '' ? who : `${who}=${does}`)).join('+'), `${lines[place]}`,
  ].filter((part) => part !== '').join(' ')), ...left.map(({ words, line }) => `not: ${words} ${line}`)];
}

const ARTICLE = `---
title: "How we work: from a ticket to a release"
stage: 1
---

An agent makes a plan first. Here is who does what:

1. This list is not it: it stands alone.

## How I run it

You say what you want.

## 1. Plan

The work begins with \`/propose\`. When something is not clear I ask the PM.

## 2. Plan review

For a small task you can skip this stage. If I ask, the lead reads the plan as well. The PM answers.

\`\`\`
## 3. Not a stage
\`\`\`

## 3. Code

At 3 PM this can lead to trouble, so lead the way.

### 1. A part of it

Something small.

## 4. PR

A skill, \`/create-pr\`, does it. The lead merges, and then a human QA looks at it.

## What is next

1. More.
2. Much more.
`;

describe('a text of any kind', () => {
  it('an article: the headings with numbers, with the first command of each and those who take part', () => {
    expect(reads(ARTICLE)).toStrictEqual(['the numbered headings', 'How we work', 'PM Lead QA', ['Plan /propose PM 14', 'Plan review? PM+Lead 18', 'Code 26', 'PR /create-pr Lead+QA 34']]);
  });

  it.each<[string, string, readonly unknown[]]>([
    ['plain lines', 'Plan\nCode\n\nReview', ['the lines', 'notes', '', ['Plan 1', 'Code 2', 'Review 4']]],
    ['arrows of any kind', 'We go\nPlan \u2192 Code -> Review => Ship > Rest and more words that make this a long line which nobody would take for the name of a stage', ['the arrows', 'notes', '', ['Plan 2', 'Code 2', 'Review 2', 'Ship 2', 'Rest and more words that make this a long line\u2026 2']]],
    ['a list with numbers', '# Bug fix\n\n1. **Reproduce**: see it with your own eyes\n2. Find the cause\n3. Fix it - with a test\n4. Check (optional)', ['the numbered list', 'Bug fix', '', ['Reproduce 3', 'Find the cause 4', 'Fix it 5', 'Check? 6']]],
    ['ticks with words for the agent', '- [x] Plan \u00B7 say: Write a plan into plans/ \u00B7 done: a new plan is there\n- [x] Build \u00B7 say: Carry out the plan\n- [ ] Ship', ['the list', 'notes', '', ['Plan Write a plan into plans/ 1', 'Build Carry out the plan 2', 'Ship 3']]],
    ['any word before the number, in any language', '## \u042D\u0442\u0430\u043F 1. \u041F\u043B\u0430\u043D\n\n\u0422\u0435\u043A\u0441\u0442\n\n## \u042D\u0442\u0430\u043F 2. \u041A\u043E\u0434\n\n\u0417\u0430\u043F\u0443\u0441\u0442\u0438 `/apply`.\n\n## \u042D\u0442\u0430\u043F 3. \u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430', ['the numbered headings', 'notes', '', ['\u041F\u043B\u0430\u043D 1', '\u041A\u043E\u0434 /apply 5', '\u041F\u0440\u043E\u0432\u0435\u0440\u043A\u0430 9']]],
    ['headings without numbers', '# Release\n\n## Freeze\n\nx\n\n## Test\n\nThe testers have it.\n\n## Publish\n\nz', ['the headings', 'Release', 'QA', ['Freeze 3', 'Test QA 7', 'Publish 11']]],
    ['a fence is no list', '```\n1. a\n2. b\n```\n\nDraft\nPublish', ['the lines', 'notes', '', ['Draft 6', 'Publish 7']]],
    ['people in a list', '1. Plan \u00B7 with: PM, DevOps\n2. Code \u00B7 say: /code\n3. Release \u00B7 with: DevOps', ['the numbered list', 'notes', 'PM DevOps', ['Plan PM+DevOps 1', 'Code /code 2', 'Release DevOps 3']]],
    ['words that look like people', '## 1. Call\n\nAt 3 PM. This can lead to trouble, so lead the way.\n\n## 2. Send\n\nThe tester has it.', ['the numbered headings', 'notes', 'QA', ['Call 1', 'Send QA 5']]],
    ['two with one name, and one without any', 'Plan\nplan\n\n**\nCode', ['the lines', 'notes', '', ['Plan 1', 'Code 5'], 'not: plan 2']],
    ['numbers that do not go up are no stages', '1. One\n5. Five\n2. Two\n\n- a\n- b', ['the list', 'notes', '', ['a 5', 'b 6'], 'not: One 1', 'not: Five 2', 'not: Two 3']],
  ])('%s', (_what, text, read) => {
    expect(reads(text)).toStrictEqual(read);
  });

  it.each<[string, string, readonly unknown[]]>([
    ['words for an agent stay sign by sign, and so does a name', '1. code_review \u00B7 say: /review_code in my_file.py with *.ts\n2. **Ship** it \u00B7 say: `/ship now`\n3. _Look_ \u00B7 say: **`', ['the numbered list', 'notes', '', ['code_review /review_code in my_file.py with *.ts 1', 'Ship it /ship now 2', 'Look **` 3']]],
    ['a name in bold letters, with what is said about it behind', '- **Plan:** write it down\n- **Code** - with tests\n- **Ship** | now', ['the list', 'notes', '', ['Plan 1', 'Code 2', 'Ship 3']]],
    ['a list whose numbers are all the same', '1. Plan\n1. Code\n1. Review', ['the numbered list', 'notes', '', ['Plan 1', 'Code 2', 'Review 3']]],
    ['lines with numbers that say nothing', '3. Plan\n9) Code', ['the lines', 'notes', '', ['Plan 1', 'Code 2']]],
    ['a heading that says more about its stage', '## 1. Plan \u00B7 say: /propose \u00B7 with: QA\n\n## 2. Code | with: PM\n\n## 3. A \u00B7 b', ['the numbered headings', 'notes', 'QA PM', ['Plan /propose QA 1', 'Code PM 3', 'A \u00B7 b 5']]],
    ['somebody who is written in two ways', '## 1. Review \u00B7 with: qa, QA\n\nThen QA looks at it.\n\n## 2. Ship\n\nQA again.', ['the numbered headings', 'notes', 'QA', ['Review QA 1', 'Ship QA 5']]],
    ['a picture or a link before the first heading', '[![Build](a.svg)](b)\n\n## 1. Plan\n\n## 2. Code', ['the numbered headings', 'notes', '', ['Plan 3', 'Code 5']]],
    ['boxes to tick without a list', '[ ] Plan\n[x] Code', ['the lines', 'notes', '', ['[ ] Plan 1', '[x] Code 2']]],
  ])('%s', (_what, text, read) => {
    expect(reads(text)).toStrictEqual(read);
  });

  it.each<[string, string, readonly unknown[]]>([
    ['marks around parts of the words for an agent are words of it, and those around all of them are not', '1. Check \u00B7 say: `/lint` and then `/test`\n2. Read \u00B7 say: **Read** the plan and **stop**\n3. Ship \u00B7 say: **`/ship now`**', ['the numbered list', 'notes', '', ['Check `/lint` and then `/test` 1', 'Read **Read** the plan and **stop** 2', 'Ship /ship now 3']]],
    ['a list below each heading is no list of the stages, also when all of them begin with the same number', '## Plan\n1. Write it down\n\n## Code\n1. Do it with tests', ['the headings', 'notes', '', ['Plan 1', 'Code 4']]],
  ])('%s', (_what, text, read) => {
    expect(reads(text)).toStrictEqual(read);
  });

  const THREE = ['Plan 1', 'Code 4', 'Review 6'];
  it.each<[string, string, readonly unknown[]]>([
    ['numbers below numbers', '1. Plan\n   1. ask the PM\n   2. write it down\n2. Code\n   1. tests first\n3. Review', ['the numbered list', 'notes', '', THREE, 'not: ask the PM 2', 'not: write it down 3', 'not: tests first 5']],
    ['numbers below points', '- Plan\n  1. ask the PM\n  2. write it down\n- Code\n  - tests first\n- Review', ['the list', 'notes', '', THREE, 'not: ask the PM 2', 'not: write it down 3', 'not: tests first 5']],
    ['points behind a tab', '- Plan\n\t- ask the PM\n  \t- write it down\n- Code\n\n- Review', ['the list', 'notes', '', THREE, 'not: ask the PM 2', 'not: write it down 3']],
    ['a text between a stage and its parts', '- Plan\n\nFirst:\n  1. ask the PM\n  2. write it down\n- Code', ['the list', 'notes', '', ['Plan 1', 'Code 6'], 'not: ask the PM 4', 'not: write it down 5']],
    ['a list below one point', '- How we work\n    - Plan\n    - Code\n        - tests first', ['the list', 'notes', '', ['How we work 1', 'Plan 2', 'Code 3'], 'not: tests first 4']],
    ['what an agent has said', '\u25CF 1. Plan\n     - ask the PM\n  2. Code\n  3. Review', ['the numbered list', 'notes', '', ['Plan 1', 'Code 3', 'Review 4'], 'not: ask the PM 2']],
    ['what an agent has said, without what stood before its first row', '1. Plan\n  2. Code\n  3. Review\n     1. by the lead', ['the numbered list', 'notes', '', ['Plan 1', 'Code 2', 'Review 3'], 'not: by the lead 4']],
  ])('the parts of a stage are no stages, and it is said that they were not taken: %s', (_what, text, read) => {
    expect(reads(text)).toStrictEqual(read);
  });

  it('of what was not taken from a list it is said why', () => {
    const read = readWorkflow('1. Plan\n   - **Ask** the PM\n   - ---\n2. Code\n\n- lint\n  - twice\n\n1. More', 'notes');
    expect('left' in read && read.left).toStrictEqual([
      { words: 'Ask the PM', why: 'It is a part of \u201CPlan\u201D.', line: 2 }, { words: 'lint', why: 'It is in another list.', line: 6 }, { words: 'twice', why: 'It is in another list.', line: 7 }, { words: 'More', why: 'It is in another list.', line: 9 },
    ]);
  });

  it.each<[string, string, readonly unknown[]]>([
    ['one left out', '1. Plan\n2. Code\n4. Review\n5. Test', ['the numbered list', 'notes', '', ['Plan 1', 'Code 2', 'Review 3', 'Test 4']]],
    ['one that goes back behind a heading is of another list', '1. Plan\n2. Code\n4. Review\n\n## Notes\n\n3. The third one', ['the numbered list', 'notes', '', ['Plan 1', 'Code 2', 'Review 3'], 'not: The third one 7']],
    ['one twice, and behind a heading', '1. Plan\n2. Code\n2. Review\n\n## Later\n\n3. Test', ['the numbered list', 'notes', '', ['Plan 1', 'Code 2', 'Review 3', 'Test 7']]],
    ['of headings, and things that only begin with a number', '## 1. Plan\n## 2. Code\n## 4. Review\n## 4. Test\n## 10 things\n## 3 things to know', ['the numbered headings', 'notes', '', ['Plan 1', 'Code 2', 'Review 3', 'Test 4']]],
    ['of headings with the same word before it', '## Stage 1 Plan\n## Stage 2 Code\n## stage 4 Review\n## Top 10 mistakes', ['the numbered headings', 'notes', '', ['Plan 1', 'Code 2', 'Review 3']]],
  ])('a number that is missing or there twice ends nothing: %s', (_what, text, read) => {
    expect(reads(text)).toStrictEqual(read);
  });

  it.each<[string, string, readonly unknown[]]>([
    ['with a column of numbers, and a command anywhere', 'How we work:\n\n| # | Stage | Who | Command |\n|---|:---:|---|---|\n| 1 | **Plan** | Dev | `/opsx:propose` |\n| 2 | Code \\| tests | Dev | run /opsx:apply |\n| 3 | Review (optional) | Lead | |\n| 4 | | | |\n\n| not | this |', ['the table', 'notes', '', ['Plan /opsx:propose 5', 'Code | tests /opsx:apply 6', 'Review? 7']]],
    ['without signs at its edges, behind a small one', '| a | b |\n|---|---|\n| one | row |\n\nStage | Who\n--- | ---\n| 1. Plan | Dev\nCode | Dev', ['the table', 'notes', '', ['Plan 7', 'Code 8']]],
  ])('a table: %s', (_what, text, read) => {
    expect(reads(text)).toStrictEqual(read);
  });

  it('is called as its file, as far as that is a name', () => {
    expect([reads('1. A\n2. B', 'x'.repeat(60))[1], reads('1. A\n2. B', 'my.way')[1]]).toStrictEqual([`${'x'.repeat(47)}\u2026`, 'my.way']);
  });

  it('nobody finds stages in a sentence, in nothing, or in the chapters of a book', () => {
    const why = 'No stages found here. A stage is a line of its own, a part of a list, or a heading with a number.';
    const book = Array.from({ length: 13 }, (_, chapter) => `## Chapter\n\n${'A long sentence that tells how it went on, and goes on and on for a while without an end. '.repeat(chapter + 1)}`).join('\n\n');
    expect(['   ', 'This is a long text that speaks about nothing in particular and goes on and on for a while without any stage in it at all, really.', book].map((text) => reads(text))).toStrictEqual([[why, null], [why, null], [why, null]]);
  });

  it('what is too much is left out, and it is said what that is', () => {
    const many = Array.from({ length: 26 }, (_, number) => `${number + 1}. Stage ${number + 1}`).join('\n');
    expect(reads(many).slice(4)).toStrictEqual(['not: Stage 25 25', 'not: Stage 26 26']);
    const read = readWorkflow(`1. Plan \u00B7 say: ${'x'.repeat(501)}\n2. Code`, 'notes');
    expect('left' in read && [read.left.map(({ why, line }) => [why, line]), read.workflow.stages.map(({ say }) => say)]).toStrictEqual([[['An agent is told at most 500 signs.', 1]], ['', '']]);
    const all = Array.from({ length: 13 }, (_, number) => `P${number}`);
    const crowd = readWorkflow(`1. Plan \u00B7 with: ${all.join(', ')}\n2. Code \u00B7 with: p12, ${'z'.repeat(49)}, QA`, 'notes');
    expect('workflow' in crowd && [crowd.workflow.people.length, crowd.workflow.stages.map((one) => Object.keys(one.with).length), crowd.left.map(({ words, why, line }) => [words.slice(0, 3), why, line])]).toStrictEqual([12, [12, 0], [['P12', 'At most 12 people take part.', 1], ['zzz', 'The name of somebody who takes part has at most 48 signs.', 2], ['QA', 'At most 12 people take part.', 2]]]);
    // The same in the file of another board.
    const other = readWorkflow(JSON.stringify({ people: ['PM'], steps: [{ name: 'Plan', with: all }] }), 'notes');
    expect('workflow' in other && [other.workflow.people.length, other.left.map(({ words }) => words)]).toStrictEqual([12, ['P11', 'P12']]);
  });
});

describe('JSON', () => {
  it('as we write it is taken as it is, with everything in it', () => {
    const own = workflowIn('{"name":"Shop","agentsMove":false,"people":["PM"],"widths":{"PM":150},"team":7,"stages":[{"id":"a","name":"Plan","say":"/propose","with":{"PM":"answers"},"colour":"red"},{"id":"b","name":"Fixes","optional":true,"backTo":"a","tooOften":3,"askMe":true}]}', 'x');
    if ('wrong' in own) throw new Error(own.wrong.why);
    expect(readWorkflow(`\uFEFF${asFile(own.workflow)}`, 'other')).toStrictEqual({ by: 'JSON', workflow: own.workflow, lines: [12, 21], left: [] });
  });

  it.each<[string, string, readonly unknown[]]>([
    ['only names', '["Plan", "Code"]', ['JSON', 'notes', '', ['Plan 1', 'Code 1']]],
    ['of another board', '{"title":"x","columns":[\n{"id":"dev","title":"Dev"},\n\n{"id":"review","name":"Review","prompt":"Review the changes","back":"dev","skip":true}]}', ['JSON', 'notes', '', ['Dev 2', 'Review? Review the changes <dev 4']]],
    ['people in words, and in a list', '{"people":["DevOps",""],"steps":[{"name":"Plan","with":"PM, DevOps"},{"name":"Release","with":{"DevOps":"applies the template","QA":""}},{"name":"End","with":["QA"]}]}', ['JSON', 'notes', 'DevOps PM QA', ['Plan DevOps+PM 1', 'Release DevOps=applies the template+QA 1', 'End QA 1']]],
    ['two with one name', '{"name":"Shop","stages":["Plan",\n{"name":"plan"},\n"Code"]}', ['JSON', 'Shop', '', ['Plan 1', 'Code 3'], 'not: plan 2']],
    ['that breaks off', '{\n  "name": "Shop",\n  "stages": [\n    "Plan"\n    "Code"\n  ]\n}', ['A comma is missing before this, or a bracket is.', 5]],
    ['without stages', '{"a":1}', ['This is JSON, but there is no list of stages in it.', null]],
    ['with something that cannot be', '{\n  "stages": [\n    { "name": "Plan", "say": "a\\nb" }\n  ]\n}', ['What an agent is told has to be one line.', 3]],
  ])('%s', (_what, text, read) => {
    expect(reads(text)).toStrictEqual(read);
  });
});
