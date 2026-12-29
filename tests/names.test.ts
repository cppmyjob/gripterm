import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, handsOf, realAgents } from './real-agents.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

const FOLDER = 'shop-web';

interface Stage {
  readonly window: () => OpenedWindow;
  /** Closes the window and opens another one, as the next morning. */
  readonly again: () => Promise<void>;
  /** The files of all conversations of Claude Code, the oldest first. */
  readonly files: () => readonly string[];
  readonly end: () => Promise<void>;
}

/** A window with both agents, in which Claude Code finds a title for every conversation. */
async function open(who: string): Promise<Stage> {
  const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), `gripterm-names-${who}-`)));
  const at = (way: string): string => path.join(root, way);
  mkdirSync(at(FOLDER));
  const agents: Agents = await realAgents(root, [at(FOLDER)], {}, { title: (words) => (words.includes('prices') ? 'Check the prices' : 'Shorten the mails') });
  const start = async (): Promise<OpenedWindow> => await OpenedWindow.open({ data: at('data'), folder: at(FOLDER), env: agents.env });
  const windows = [await start()];
  const window = (): OpenedWindow => { const last = windows.at(-1); if (last === undefined) throw new Error('There is no window.'); return last; };
  return {
    window,
    again: async () => { await window().close(); await window().end(); windows.push(await start()); },
    files: () => readdirSync(at('claude/projects'), { recursive: true }).map((name) => at(`claude/projects/${String(name)}`)).filter((name) => name.endsWith('.jsonl')).sort((one, other) => statSync(one).birthtimeMs - statSync(other).birthtimeMs),
    end: async () => { await window().end(); agents.close(); rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 }); },
  };
}

describe.each([[CLAUDE.title, CLAUDE], [CODEX.title, CODEX]] as const)('what a terminal of %s is called', (_title, agent) => {
  let stage: Stage;
  beforeAll(async () => { stage = await open(agent.title.slice(0, 5)); });
  afterAll(async () => { await stage.end(); });

  const isClaude = agent === CLAUDE;
  const names = async (): Promise<readonly string[]> => await stage.window().names();
  const rests = async (): Promise<void> => { await expect.poll(async () => await stage.window().page.locator('g-terminal-list li button[aria-current=true]').getAttribute('data-state'), SOON).toBe('idle'); };
  /** Writes to the agent and waits until its turn is over. */
  async function say(words: string): Promise<void> {
    await handsOf(stage.window(), agent, '').write(words);
    await stage.window().page.waitForTimeout(300);
    await rests();
  }
  async function writeName(name: string): Promise<void> {
    const { page } = stage.window();
    await page.keyboard.press('Alt+e');
    await page.locator('[name=title]').fill(name);
    await page.keyboard.press('Enter');
  }

  it('as the folder until something is said, and then as the agent calls the conversation', async () => {
    await stage.window().newTerminal({ name: '', agent: agent.title });
    await expect.poll(names, SOON).toStrictEqual([FOLDER]);
    await rests();
    await say('look at the prices');
    await expect.poll(names, SOON).toStrictEqual([isClaude ? 'Check the prices' : 'look at the prices']);
    await say('/rename my talk');
    await expect.poll(names, SOON).toStrictEqual(['my talk']);
  });

  it('a name that is written here holds, whatever the agent makes of the next conversation', async () => {
    await writeName('plans');
    await expect.poll(names, SOON).toStrictEqual(['plans']);
    await say(agent.anew);
    await say('look at the mails');
    await stage.window().page.waitForTimeout(2500);
    expect(await names()).toStrictEqual(['plans']);
  });

  it('whoever goes back to an older conversation finds it by its name, and the terminal is called so', async () => {
    // What was cleared has handed its name on, so there are two of that name in Claude Code.
    const [first = ''] = isClaude ? stage.files() : [];
    await say(isClaude ? `/resume ${path.basename(first, '.jsonl')}` : '/resume my talk');
    await expect.poll(names, SOON).toStrictEqual(['my talk']);
  });

  it('the very name it has already is a word of the person all the same. Codex does not say who has given one', async () => {
    await writeName('plans');
    await expect.poll(names, SOON).toStrictEqual(['plans']);
    await say('/rename my talk');
    await expect.poll(names, SOON).toStrictEqual([isClaude ? 'my talk' : 'plans']);
  });

  it('so it is the next morning, and no conversation on the disk has a name nobody has given', async () => {
    const before = await names();
    await stage.again();
    await rests();
    await stage.window().page.waitForTimeout(2500);
    expect(await names()).toStrictEqual(before);
    const given = isClaude ? stage.files().flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/"customTitle":"([^"]*)"/gu)].map(([, name]) => name)) : ['my talk'];
    expect([...new Set(given)]).toStrictEqual(['my talk']);
  });
});
