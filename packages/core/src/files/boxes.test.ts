import { describe, expect, it } from 'vitest';
import { boxesIn, ticked } from './boxes';

const PLAN = '# Plan\r\n\r\n- [x] one\r\n  - [ ] two\r\n1. [X] three\r\n* [ ] four\r\n```\r\n- [ ] an example\r\n```\r\n- [link] five\r\n- [ ]six\r\n';

describe('boxes to tick', () => {
  it('are counted, and an example of one is none', () => {
    expect(boxesIn(PLAN)).toStrictEqual({ ticked: 2, all: 4 });
    expect(boxesIn('# A text\n\nwithout boxes')).toBeNull();
  });

  it('are found in a quotation too, and after an example that has fences of its own', () => {
    expect(boxesIn('> - [ ] one\n> > * [x] two\n')).toStrictEqual({ ticked: 1, all: 2 });
    expect(ticked('> - [ ] one', 0, true)).toBe('> - [x] one');
    expect(boxesIn('````md\n```\n- [ ] an example\n````\n- [ ] one\n')).toStrictEqual({ ticked: 0, all: 1 });
    expect(boxesIn('~~~\n```\n~~~\n- [ ] one\n```ts\n```js\n- [ ] an example\n```\n- [ ] two\n```a```\n- [x] three\n')).toStrictEqual({ ticked: 1, all: 3 });
  });

  it('are found after a quotation in an example, and after an example in a quotation, which ends with it', () => {
    expect(boxesIn('```md\n> ```js\n> x\n> ```\n```\n- [ ] one\n')).toStrictEqual({ ticked: 0, all: 1 });
    expect(boxesIn('> ```\n> - [ ] an example\n- [ ] one\n')).toStrictEqual({ ticked: 0, all: 1 });
    expect(boxesIn('> ```\n> - [ ] an example\n> ```\n> - [x] one\n')).toStrictEqual({ ticked: 1, all: 1 });
  });

  it('a tick changes one sign and nothing else', () => {
    expect(ticked(PLAN, 3, true)).toBe(PLAN.replace('[ ] two', '[x] two'));
    expect(ticked(PLAN, 2, false)).toBe(PLAN.replace('[x] one', '[ ] one'));
  });

  it('where there is no box nothing can be ticked', () => {
    expect([ticked(PLAN, 0, true), ticked(PLAN, 7, true), ticked(PLAN, 99, true)]).toStrictEqual([null, null, null]);
  });
});
