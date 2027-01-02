import type { Agent } from '@gripterm/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Lines, lineOf } from './put-in';

const LONG = 'word and '.repeat(20).trim();

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** An agent whose line is drawn by the test: `after` tells what stands in it after a paste and after Enter. */
function line(before: string | null, after: { readonly paste?: (text: string) => string | null; readonly enter?: () => string | null } = {}, lines = new Lines()): { readonly did: string[]; readonly put: (text: string, send?: boolean) => Promise<string | null> } {
  let now = before;
  const did: string[] = [];
  const put = async (text: string, send = true): Promise<string | null> => {
    const answer = lines.put('one', {
      look: async () => await Promise.resolve(now),
      paste: (words) => { did.push(`paste ${words}`); now = (after.paste ?? ((same): string => same))(words); },
      enter: () => { did.push('enter'); now = (after.enter ?? ((): string => ''))(); },
    }, text, send);
    await vi.advanceTimersByTimeAsync(60_000);
    return await answer;
  };
  return { did, put };
}

describe('words that are to be sent', () => {
  it('are pasted, and Enter is pressed when they are seen, however they are broken into rows', async () => {
    const { did, put } = line('', { paste: (text) => text.replace('and fix', '\n  and fi\n  x') });
    expect([await put('look and fix it'), did]).toStrictEqual([null, ['paste look and fix it', 'enter']]);
  });

  it('may be seen with their end only, when they are long', async () => {
    expect(await line('', { paste: (text) => text.slice(-60) }).put(LONG)).toBeNull();
    expect(await line('', { paste: (text) => text.slice(-10) }).put(LONG)).toContain('were not sent');
  });

  it('are waited for when the agent is slow to draw them: many of them at once can keep a computer that busy. Nobody waits for ever', async () => {
    const after = async (seconds: number): Promise<readonly [string | null, readonly string[]]> => {
      const did: string[] = [];
      const now = { line: '' };
      const takes = { look: async () => await Promise.resolve(now.line), paste: (text: string) => { setTimeout(() => { now.line = text; }, seconds * 1000); }, enter: () => { did.push('enter'); now.line = ''; } };
      const answer = new Lines().put('one', takes, 'look and fix it', true);
      await vi.advanceTimersByTimeAsync(60_000);
      return [await answer, did];
    };
    expect([await after(18), await after(22)]).toStrictEqual([[null, ['enter']], ['Your words are not seen in the line of the agent, so they were not sent. Have a look at its terminal.', []]]);
  });

  it('do not go where something is begun, and not where there is no line', async () => {
    const [begun, none] = [line('half a'), line(null)];
    expect([await begun.put('x'), begun.did]).toStrictEqual(['Something is begun in the line of the agent already. Send it or take it away in its terminal.', []]);
    expect([await none.put('x'), none.did]).toStrictEqual(['The agent shows no line to write in now. Have a look at its terminal.', []]);
  });

  it('a question that comes up before Enter stays without an answer', async () => {
    const { did, put } = line('', { paste: () => null });
    expect([await put('yes'), did]).toStrictEqual(['Your words are not seen in the line of the agent, so they were not sent. Have a look at its terminal.', ['paste yes']]);
  });

  it('have left as soon as the line is seen empty. An agent that draws may show older words there a moment later, and nothing is pressed for them', async () => {
    const did: string[] = [];
    let [now, looks] = ['', 0];
    const takes = {
      look: async (): Promise<string> => { looks += did.includes('enter') ? 1 : 0; return await Promise.resolve(looks > 1 ? 'order it' : now); },
      paste: (text: string): void => { did.push('paste'); now = text; }, enter: (): void => { did.push('enter'); now = ''; },
      unknown: { isKept: async (): Promise<boolean> => await Promise.resolve(false), asText: (): void => { did.push('as text'); }, isText: async (): Promise<boolean> => await Promise.resolve(false) },
    };
    const answer = new Lines().put('one', takes, 'order it', true);
    await vi.advanceTimersByTimeAsync(60_000);
    expect([await answer, did]).toStrictEqual([null, ['paste', 'enter']]);
  });

  it('that are still there after Enter have not left, and the person hears it. A line that goes away has taken them', async () => {
    expect(await line('', { enter: () => 'yes' }).put('yes')).toBe('Your words stand in the line of the agent and have not left it. Have a look at its terminal.');
    expect(await line('', { enter: () => null }).put('/model')).toBeNull();
  });
});

it('a text of many lines is sent when all of it is there. An agent that shows only how long it is says whether that is this one, and of half a text it says another length. A page has a minute', async () => {
  const sends = async (text: string, seconds: number): Promise<unknown> => {
    const did: string[] = [];
    const now = { line: '' };
    const agent: Pick<Agent, 'holds' | 'line'> = { line: () => now.line, holds: (seen, wanted) => seen === `[${wanted.length} signs]` };
    const place = { look: async () => await Promise.resolve({ rows: [], written: [], cursor: null }), paste: () => { now.line = '[7 signs]'; setTimeout(() => { now.line = `[${text.length} signs]`; }, seconds * 1000); }, type: () => { did.push(`enter at ${now.line}`); now.line = ''; } };
    const answer = new Lines().put('one', lineOf(place, agent), text, true);
    await vi.advanceTimersByTimeAsync(seconds * 1000 - 100);
    const tooEarly = [...did];
    await vi.advanceTimersByTimeAsync(60_000);
    return [tooEarly, did, await answer === null];
  };
  const page = 'a row\n'.repeat(1333);
  expect([await sends('one\ntwo\nthree', 4), await sends(page, 55), await sends(page, 65)]).toStrictEqual([[[], ['enter at [13 signs]'], true], [[], ['enter at [7998 signs]'], true], [[], [], false]]);
});

describe('a command that the agent does not know', () => {
  const UNKNOWN: NonNullable<Agent['unknown']> = { isKeptBack: ({ rows }, text) => rows[0] === `unknown ${text}`, keys: 'home ', isText: ({ rows }) => rows[1]?.startsWith(' ') === true };
  /** It keeps every command back but one, and says so. */
  function agent(keeps: boolean): { readonly did: string[]; readonly put: (text: string) => Promise<string | null> } {
    const did: string[] = [];
    let [now, said] = ['', ''];
    const seen = (): { readonly rows: readonly string[]; readonly written: readonly string[]; readonly cursor: number } => ({ rows: [said, now], written: [], cursor: 1 });
    const place = {
      look: async () => await Promise.resolve(seen()), paste: (text: string) => { did.push(`paste ${text}`); now = text; },
      type: (keys: string) => {
        did.push(keys);
        if (keys !== '\r') now = ` ${now}`;
        else if (now.startsWith('/') && now !== '/known') said = `unknown ${now}`;
        else now = '';
      },
    };
    const its = lineOf(place, { line: ({ rows }) => rows[1]?.trim() ?? null, ...(keeps ? { unknown: UNKNOWN } : {}) });
    return { did, put: async (text) => { const answer = new Lines().put('one', its, text, true); await vi.advanceTimersByTimeAsync(60_000); return await answer; } };
  }

  it('has not left its line while that is hidden for a moment, because the program draws', async () => {
    const did: string[] = [];
    let [now, said, hiddenUntil] = ['', '', Date.now() + 200];
    const place = {
      look: async () => await Promise.resolve({ rows: [said, now], written: [], cursor: Date.now() < hiddenUntil ? null : 1 }), paste: (text: string) => { now = text; },
      type: (keys: string) => { did.push(keys); hiddenUntil = Date.now() + 1000; if (keys !== '\r') now = ` ${now}`; else if (now.startsWith('/')) said = `unknown ${now}`; else now = ''; },
    };
    const its = lineOf(place, { line: ({ rows, cursor }) => (cursor === null ? null : rows[1]?.trim() ?? null), unknown: UNKNOWN });
    const answer = new Lines().put('one', its, '/review', true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect([await answer, did]).toStrictEqual([null, ['\r', 'home ', '\r']]);
  });

  it('goes to it as a plain text when its program keeps it back, and all others go as they are', async () => {
    const [unknown, known, text] = [agent(true), agent(true), agent(true)];
    expect([await unknown.put('/review now'), unknown.did]).toStrictEqual([null, ['paste /review now', '\r', 'home ', '\r']]);
    expect([await known.put('/known'), known.did, await text.put('look at it'), text.did]).toStrictEqual([null, ['paste /known', '\r'], null, ['paste look at it', '\r']]);
  });

  it('is sent as a text only when it is seen that it is one: a busy program would take Enter for the end of a command it does not know', async () => {
    const did: string[] = [];
    let [now, said] = ['', ''];
    const place = {
      look: async () => await Promise.resolve({ rows: [said, now], written: [], cursor: 1 }), paste: (text: string) => { now = text; },
      type: (keys: string) => { did.push(keys); if (keys !== '\r') setTimeout(() => { now = ` ${now}`; }, 3000); else if (now.startsWith('/')) said = `unknown ${now}`; else now = ''; },
    };
    const answer = new Lines().put('one', lineOf(place, { line: ({ rows }) => rows[1]?.trim() ?? null, unknown: UNKNOWN }), '/review', true);
    await vi.advanceTimersByTimeAsync(20_000);
    expect([await answer, did, now]).toStrictEqual([null, ['\r', 'home ', '\r'], '']);
  });

  it('is not sent as a text when a question has come up meanwhile: Enter would be the answer to that', async () => {
    const asks = async (afterMs: number, isTaken: boolean): Promise<readonly [string | null, readonly string[]]> => {
      const did: string[] = [];
      let rows = ['', ''];
      const place = {
        look: async () => await Promise.resolve({ rows, written: [], cursor: 1 }), paste: (text: string) => { rows = ['', text]; },
        type: (keys: string) => {
          did.push(keys);
          const [, now = ''] = rows;
          if (keys === '\r') { rows = [`unknown ${now}`, now]; return; }
          if (isTaken) rows = ['', ` ${now}`];
          setTimeout(() => { rows = ['May I go on?']; }, afterMs);
        },
      };
      const answer = new Lines().put('one', lineOf(place, { line: (now) => now.rows[1]?.trim() ?? null, unknown: UNKNOWN }), '/review', true);
      await vi.advanceTimersByTimeAsync(60_000);
      return [await answer, did];
    };
    // A busy program has not even taken the keys yet when it asks, and another one asks in the moment before Enter.
    const refused = ['Your words stand in the line of the agent and have not left it. Have a look at its terminal.', ['\r', 'home ']];
    expect([await asks(1000, false), await asks(100, true)]).toStrictEqual([refused, refused]);
  });

  it('stays there when nobody knows how to make a text of it, and the person hears that', async () => {
    const other = agent(false);
    expect([await other.put('/review'), other.did]).toStrictEqual(['Your words stand in the line of the agent and have not left it. Have a look at its terminal.', ['paste /review', '\r']]);
  });

  it('of an agent that nobody knows here there is no line', async () => {
    const place = { look: vi.fn(async () => await Promise.resolve({ rows: [], written: [], cursor: null })), paste: () => undefined, type: () => undefined };
    const answer = new Lines().put('one', lineOf(place, undefined), 'x', true);
    // It may only be drawing, and a slow computer takes its time for that.
    await vi.advanceTimersByTimeAsync(2000);
    const looks = place.look.mock.calls.length;
    await vi.advanceTimersByTimeAsync(2000);
    expect([await answer, place.look.mock.calls.length > looks]).toStrictEqual(['The agent shows no line to write in now. Have a look at its terminal.', true]);
  });
});

describe('a path', () => {
  it('is put there and not sent, also after what is begun, and then with a space between them', async () => {
    const [empty, begun] = [line(''), line('look at')];
    expect([await empty.put('C:\\a.md', false), empty.did]).toStrictEqual([null, ['paste C:\\a.md']]);
    expect([await begun.put('C:\\a.md', false), begun.did]).toStrictEqual([null, ['paste  C:\\a.md']]);
  });

  it('waits until the one before it is seen, because an agent may take two that come in one breath for one, but not for ever', async () => {
    const did: string[] = [];
    const now = { line: 'look at' };
    const lines = new Lines();
    const one = { look: async () => await Promise.resolve(now.line), paste: (text: string) => { did.push(text); }, enter: () => undefined };
    const all = ['a.png', 'b.png', 'c.png'].map(async (text) => await lines.put('one', one, text, false));
    const [another] = [lines.put('two', one, 'x.png', false), await vi.advanceTimersByTimeAsync(1000)];
    expect([await all[0], await another, did]).toStrictEqual([null, null, [' a.png', ' x.png']]);
    now.line = 'look at [Image #1]';
    await vi.advanceTimersByTimeAsync(1000);
    expect(did.slice(2)).toStrictEqual([' b.png']);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(did.slice(3)).toStrictEqual([]);
    await vi.advanceTimersByTimeAsync(5000);
    expect([await Promise.all(all), did.slice(3)]).toStrictEqual([[null, null, null], [' c.png']]);
  });

  it('goes there also when the terminal of the one before it was gone just then', async () => {
    const did: string[] = [];
    const [lines, takes] = [new Lines(), { paste: (text: string) => { did.push(text); }, enter: () => undefined }];
    const first = lines.put('one', { ...takes, look: async () => await Promise.reject(new Error('gone')) }, 'a.png', false).catch((error: unknown) => String(error));
    const second = lines.put('one', { ...takes, look: async () => await Promise.resolve('') }, 'b.png', false);
    await vi.advanceTimersByTimeAsync(5000);
    expect([await first, await second, did]).toStrictEqual(['Error: gone', null, ['b.png']]);
  });

  it('answers no question', async () => {
    const { did, put } = line(null);
    expect([await put('C:\\yes.md', false), did]).toStrictEqual(['The agent shows no line to write in now. Have a look at its terminal.', []]);
  });
});
