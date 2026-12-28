import { describe, expect, it, vi } from 'vitest';
import { type Acts, drawDocument } from './document';

const acts = (over: Partial<Acts> = {}): Acts => ({ tick: vi.fn(), open: vi.fn(), visit: vi.fn(), ...over });
const drawn = (text: string, over: Partial<Acts> = {}): HTMLElement => {
  const place = document.createElement('div');
  place.append(...drawDocument(text, acts(over)));
  return place;
};
/** The elements without what only the page needs. */
const shape = (text: string): string => drawn(text).innerHTML.replaceAll(/ data-line="\d+"/gu, '').replaceAll('\n', '');

describe('a document as it is meant to be read', () => {
  it.each<[string, string, string]>([
    ['a heading and words', '# Plan\n\none *two* **three** ~~four~~ `five`', '<h1>Plan</h1><p>one <em>two</em> <strong>three</strong> <s>four</s> <code>five</code></p>'],
    ['lists in lists', '- a\n  1. b\n- c', '<ul><li>a<ol><li>b</li></ol></li><li>c</li></ul>'],
    ['a list that goes on counting', '3. a\n4. b', '<ol start="3"><li>a</li><li>b</li></ol>'],
    ['a table', '| a | b |\n|---|--:|\n| 1 | 2 |', '<table><thead><tr><th>a</th><th style="text-align: right;">b</th></tr></thead><tbody><tr><td>1</td><td style="text-align: right;">2</td></tr></tbody></table>'],
    ['a piece of code', '```ts\nconst a = "<b>";\n```\n\n    indented', '<pre><code>const a = "&lt;b&gt;";</code></pre><pre><code>indented</code></pre>'],
    ['a quotation, a line and a break', '> a\n\n---\n\nb  \nc\nd', '<blockquote><p>a</p></blockquote><hr><p>b<br>cd</p>'],
  ])('%s', (_what, text, elements) => {
    expect(shape(text)).toBe(elements);
  });

  it('the lines at the beginning that are for a program stand apart, and do not move the others', () => {
    const place = drawn('---\ntitle: Plan\n---\n# Plan');
    expect([place.querySelector('pre')?.textContent, place.querySelector('h1')?.dataset.line]).toStrictEqual(['title: Plan', '3']);
  });

  it('a picture is its words until somebody has found it, and one from elsewhere stays that', () => {
    const place = drawn('![the cart](img/my%20cart.png) ![](https://example.com/seen.png) ![x](//server/share/a.png)');
    expect([...place.querySelectorAll('em')].map(({ textContent, title, dataset }) => [textContent, title, dataset.picture])).toStrictEqual([
      ['[the cart]', 'img/my cart.png', 'img/my%20cart.png'], ['[a picture]', 'https://example.com/seen.png', undefined], ['[x]', '//server/share/a.png', undefined],
    ]);
  });
});

describe('what somebody else has written does nothing by itself', () => {
  it('no element and no script comes out of the text', () => {
    const place = drawn('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)> <a href="https://example.com">x</a>');
    expect([place.querySelector('script, img, a'), place.textContent.includes('<script>')]).toStrictEqual([null, true]);
  });

  it.each(['javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'vscode://file/C:/a', 'file://server/share/a.md', '//server/share/a.md', '\\\\\\\\server\\\\share', 'data:text/html,x', 'mailto:a@example.com', '%E0%A4%A'])('an address that leads somewhere else is only words: %s', (address) => {
    const place = drawn(`[here](<${address}>)`);
    expect([place.querySelector('a, button'), place.textContent.includes('here')]).toStrictEqual([null, true]);
  });
});

describe('what a person can press', () => {
  it('a box, by its line in the file. It shows what is in the file until that has changed, and one in the code is none', () => {
    const tick = vi.fn();
    const place = drawn('# Plan\n\n- [ ] one `a.ts`\n  - [x] two\n\n```\n- [ ] no\n```', { tick });
    document.body.append(place);
    const boxes = [...place.querySelectorAll('input')];
    expect(place.querySelector('label')?.textContent).toBe('one a.ts');
    boxes[0]?.click();
    place.querySelectorAll('label')[1]?.click();
    expect(tick.mock.calls).toStrictEqual([[2, true], [3, false]]);
    expect(boxes.map(({ checked }) => checked)).toStrictEqual([false, true]);
    place.remove();
  });

  it('a link to a file, with its line, and one to the web. Where they lead is said before', () => {
    const [open, visit] = [vi.fn(), vi.fn()];
    const place = drawn('[plan](docs/my%20plan.md#L7) [top](/README.md) [whole](file:///C:/work/a.md) [web](https://example.com/a) https://example.com/b', { open, visit });
    const links = [...place.querySelectorAll('button')];
    for (const link of links) link.click();
    expect(open.mock.calls.map(([path, line]: readonly unknown[]) => [path, line])).toStrictEqual([['docs/my plan.md', 7], ['/README.md', null], ['C:/work/a.md', null]]);
    expect(visit.mock.calls).toStrictEqual([['https://example.com/a'], ['https://example.com/b']]);
    expect(links.map(({ title }) => title)).toStrictEqual(['docs/my plan.md#L7', '/README.md', 'file:///C:/work/a.md', 'https://example.com/a', 'https://example.com/b']);
  });

  it('a link to another place of the same document goes there', () => {
    const place = drawn('[there](#two-words)\n\n## Two words!');
    const heading = place.querySelector('h2');
    const seen = vi.fn();
    if (heading !== null) heading.scrollIntoView = seen;
    place.querySelector('button')?.click();
    expect(seen).toHaveBeenCalledOnce();
  });

  it('words that may be a file are marked, so that somebody can find out', () => {
    const place = drawn('Look at `src/a.ts:12` and `npm test`.');
    expect([...place.querySelectorAll<HTMLElement>('code')].map(({ dataset }) => [dataset.path, dataset.at])).toStrictEqual([['src/a.ts', '12'], [undefined, undefined]]);
  });
});
