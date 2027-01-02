import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Locator } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { PATIENT, SOON } from './patience.ts';
import { type Agents, CLAUDE, CODEX, handsOf, realAgents } from './real-agents.ts';
import { FOR_THE_WINDOW, WITH_A_CLICK } from './this-system.ts';
import { OpenedWindow } from './window.ts';

vi.setConfig(PATIENT);

/** How a terminal tells a program of a button of the mouse, after the first sign: one that is pressed, alone or with Ctrl. */
const CLICK = /^\[<(?:[012]|1[678]);/u;
const PLAN = 'my \u043F\u043B\u0430\u043D \u2116 2.md';
const BOTH = [[CLAUDE.title, CLAUDE], [CODEX.title, CODEX]] as const;

const root = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'gripterm-files-')));
const at = (way: string): string => path.join(root, ...way.split('/'));
const FAR = at('other-shop/source/code/web/delivery.ts');
let agents: Agents;
let window: OpenedWindow;

function put(way: string, text: string): void {
  mkdirSync(path.dirname(at(way)), { recursive: true });
  writeFileSync(at(way), text);
}

beforeAll(async () => {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: 'Ann', GIT_AUTHOR_EMAIL: 'a@example.com', GIT_COMMITTER_NAME: 'Ann', GIT_COMMITTER_EMAIL: 'a@example.com' };
  put('work/src/a.ts', 'one\ntwo\nthree\nfour\n');
  put(`work/docs/${PLAN}`, '# Plan\n');
  put('other-shop/source/code/web/delivery.ts', 'export const free = 50;\n');
  for (const project of ['work', 'other-shop']) for (const args of [['init', '-q', '-b', 'main'], ['add', '-A'], ['commit', '-qm', 'First']]) execFileSync('git', args, { cwd: at(project), env, windowsHide: true });
  mkdirSync(at('trace'));
  mkdirSync(at('temp'));
  agents = await realAgents(root, [at('work')], { tui: 'fullscreen' }, { told: `Look at src/a.ts:3 and at ${FAR} please.` });
  // What lies in the folder for things nobody needs tomorrow is no work, and this test lies there: so it moves that folder. Every git writes down what it was asked.
  window = await OpenedWindow.open({ data: at('data'), folder: at('work'), env: { ...agents.env, TEMP: at('temp'), TMP: at('temp'), TMPDIR: at('temp'), GIT_TRACE2_EVENT: at('trace') } });
  await window.page.setViewportSize({ width: 1536, height: 900 });
});
afterAll(async () => {
  // As a person does it: then the agents have gone when it is over, and hold no file any more.
  await window.close();
  await window.end();
  agents.close();
  rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
});

/** How often the program has started git. The agents have a git of their own, and ask it in another way. */
const asksOfGit = (): number => readdirSync(at('trace')).flatMap((name) => readFileSync(at(`trace/${name}`), 'utf8').split('\n')).filter((line) => line.includes('"event":"start"') && line.includes('"core.fsmonitor=false","-c","log.showSignature=false","-c","core.longpaths=true"')).length;
const rows = async (): Promise<readonly string[]> => await window.page.locator('g-recent-files .name').allInnerTexts();
const inTree = (name: string): Locator => window.page.locator('g-all-files li button', { hasText: name }).first();
const openFile = async (): Promise<string | null> => (await window.page.locator('g-file-view h3').count() === 0 ? null : await window.page.locator('g-file-view h3').getAttribute('title'));
const plain = (words: string): string => words.replaceAll(/\s/gu, '');
/** What stands on the screen since the person has written the last time. */
const lastWords = async (): Promise<string> => { const all = plain(await window.screen()); return all.slice(Math.max(all.lastIndexOf('\u276F'), all.lastIndexOf('\u203A'))); };
const becomes = async (name: string, kind: string): Promise<void> => { await expect.poll(async () => await window.kind(name), SOON).toBe(kind); };
/** The person is done with the files, and with this terminal: there is none left then. */
async function leaves(name: string): Promise<void> {
  await window.page.keyboard.press('Alt+f');
  await becomes(name, 'idle');
  await window.page.keyboard.press('Alt+x');
  await expect.poll(async () => await window.names(), SOON).toStrictEqual([]);
}
/** Whatever the page has typed for an agent from here on. */
const listen = async (): Promise<void> => {
  await window.page.evaluate(`(() => {
    window.typed = [];
    const { send } = WebSocket.prototype;
    WebSocket.prototype.send = function (words) {
      const { kind, deed } = JSON.parse(words);
      if (kind === 'command' && deed.kind === 'type') window.typed.push(deed.text);
      return send.call(this, words);
    };
  })()`);
};
/** Only a click, and Escape. That somebody looks at it or does not any more, and where the mouse is, an agent may hear. */
const clicksAndEscape = async (): Promise<readonly string[]> => (await window.page.evaluate<readonly string[]>('window.typed')).filter((text) => text === '\u001B' || CLICK.test(text.slice(1)));
/** Takes away what stands in the line of the agent and begins so. On a busy computer the agent is still at these keys when the last one is pressed, and whoever comes next would find something begun there. */
async function wipe(begins: string): Promise<void> {
  for (let sign = 0; sign < 200; sign += 1) await window.page.keyboard.press('Backspace');
  await expect.poll(lastWords, SOON).not.toContain(begins);
}
/** Where the words lead that the mouse is over, on the screen or in the file that is open. */
async function over(words: string, part?: string): Promise<string> {
  const { x, y } = await window.middleOf(words, part);
  // It comes from somewhere: a mouse that stands still points at nothing new.
  await window.page.mouse.move(x - 40, y);
  await window.page.mouse.move(x, y);
  return await window.page.locator('g-app > footer').innerText();
}

const pressWithCtrl = async (words: string, part?: string): Promise<void> => {
  const { x, y } = await window.middleOf(words, part);
  await window.page.keyboard.down(WITH_A_CLICK.key);
  await window.page.mouse.click(x, y);
  await window.page.keyboard.up(WITH_A_CLICK.key);
};
const inTheTerminal = async (): Promise<boolean> => await window.page.evaluate("document.activeElement.classList.contains('xterm-helper-textarea')");
/** What the person writes now stands in the line of the agent. */
async function reachesTheAgent(): Promise<void> {
  await window.page.keyboard.type('hear me');
  await expect.poll(lastWords, SOON).toContain('hearme');
  await wipe('hear');
}

it('a file with a long name keeps to its place, and nothing pushes the window aside', async () => {
  const { page } = window;
  put('work/a folder with quite a long name/and another one that lies in it/a review that somebody has given a very long name 2026-12-29.md', '# Review\n');
  await window.newTerminal({ name: 'long', agent: CLAUDE.title });
  await page.keyboard.press('Alt+f');
  await page.locator('g-recent-files .name').first().click({ timeout: SOON.timeout });
  // Markdown opens like any other file, and is there to be read after one press.
  await page.locator('g-file-view .cm-content').waitFor(SOON);
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await page.locator('g-file-view g-document').waitFor(SOON);
  const button = page.getByRole('button', { name: 'Close the file' });
  await button.focus();
  // The browser brings into view whatever gets the keyboard, and would move the whole window for that.
  expect(await page.evaluate(`(() => {
    const [panel, button] = ['g-files', 'g-file-view [aria-label="Close the file"]'].map((part) => document.querySelector(part).getBoundingClientRect());
    const places = [document.scrollingElement, document.body, document.querySelector('g-app')];
    for (const place of places) place.scrollLeft = 100;
    return { isInside: button.right <= panel.right && panel.right <= innerWidth, moved: places.map((place) => place.scrollLeft) };
  })()`)).toStrictEqual({ isInside: true, moved: [0, 0, 0] });
  // The next one would open to be read, too.
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await button.click();
  await leaves('long');
  rmSync(at('work/a folder with quite a long name'), { recursive: true });
});

it('in half of a wide screen with large letters nothing that can be pressed is beside the window', async () => {
  const { page } = window;
  put('work/a review that somebody has given a very long name 2026-12-29.md', '# Review\n');
  await window.newTerminal({ name: 'half', agent: CLAUDE.title });
  await page.keyboard.press('Alt+f');
  await page.locator('g-recent-files .name').first().click({ timeout: SOON.timeout });
  await page.locator('g-file-view .cm-content').waitFor(SOON);
  await page.setViewportSize({ width: 960, height: 700 });
  expect(await page.evaluate(`(() => {
    const beside = (parts) => [...document.querySelectorAll(parts)].filter((one) => one.getBoundingClientRect().right > innerWidth).map((one) => one.textContent);
    const pile = document.querySelector('g-files .pile');
    return [beside('g-file-view header button'), beside('g-app > footer > span'), pile.scrollWidth - pile.clientWidth];
  })()`)).toStrictEqual([[], [], 0]);
  await page.setViewportSize({ width: 1536, height: 900 });
  await page.getByRole('button', { name: 'Close the file' }).click();
  await leaves('half');
  rmSync(at('work/a review that somebody has given a very long name 2026-12-29.md'));
});

it('a path in a document leads to the project beside, while it is written and while it is read, and back again', async () => {
  const { page } = window;
  const [NAMED, EDITOR] = ['other-shop/source/code/web/delivery.ts', 'g-file-view .cm-content'];
  put('work/docs/findings.md', `# Findings\n\nIt is in \`${NAMED}:1\` and nowhere else.\n`);
  await window.newTerminal({ name: 'reader', agent: CLAUDE.title });
  await page.keyboard.press('Alt+f');
  await page.locator('g-recent-files .name', { hasText: 'findings.md' }).click({ timeout: SOON.timeout });
  await page.locator(EDITOR, { hasText: 'nowhere else' }).waitFor(SOON);
  await expect.poll(async () => await over(`${NAMED}:1`, EDITOR), SOON).toBe(`${WITH_A_CLICK.words} opens ${FAR}, line 1`);
  await pressWithCtrl(`${NAMED}:1`, EDITOR);
  await expect.poll(openFile, SOON).toBe(FAR);
  const isInTheFile = async (): Promise<boolean> => await page.evaluate("document.activeElement.matches('g-file-view .cm-content, g-document')");
  await expect.poll(isInTheFile, SOON).toBe(true);
  await page.keyboard.press('Alt+ArrowLeft');
  await expect.poll(openFile, SOON).toBe(at('work/docs/findings.md'));
  await page.getByRole('button', { name: 'Read', exact: true }).click();
  await page.locator('g-document .link').click();
  await expect.poll(openFile, SOON).toBe(FAR);
  await page.locator('g-file-view .back').click();
  await page.locator('g-document .link').waitFor(SOON);
  await expect.poll(isInTheFile, SOON).toBe(true);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.keyboard.press('Escape');
  await leaves('reader');
  rmSync(at('work/docs/findings.md'));
});

describe.each(BOTH)('%s', (name, agent) => {
  it('works in two repositories: both are found when the panel is opened, and until then nobody has asked git. A file it has only named is no recent one until somebody writes into it', async () => {
    const { page } = window;
    await window.newTerminal({ name, agent: agent.title });
    await becomes(name, 'idle');
    const before = asksOfGit();
    await handsOf(window, agent, name).write(`order:tell for:${agent.title.slice(0, 5)} message:1`);
    await expect.poll(async () => plain(await window.screen()), SOON).toContain('delivery.tsplease.');
    await becomes(name, 'idle');
    // So long it takes until the names are read off the screen.
    await new Promise((resolve) => { setTimeout(resolve, 1500); });
    expect(asksOfGit() - before).toBe(0);
    await page.keyboard.press('Alt+f');
    await expect.poll(async () => await page.locator('g-works-in').innerText(), SOON).toContain('other-shop');
    await expect.poll(async () => await page.locator('g-recent-files').innerText(), SOON).toContain('Nothing is changed here now.');
    writeFileSync(FAR, 'export const free = 60;\n');
    await page.evaluate("window.dispatchEvent(new Event('focus'))");
    await expect.poll(rows, SOON).toStrictEqual(['delivery.ts']);
    writeFileSync(FAR, 'export const free = 50;\n');
  });

  it.runIf(agent.title === CLAUDE.title)('a word on its screen is marked although it listens to the mouse, and the right button copies it, with one key held', async () => {
    const { page } = window;
    await page.locator('.xterm.enable-mouse-events').waitFor(SOON);
    // When the agent draws its screen anew in between nothing is marked any more, and a person does it once more.
    await expect.poll(async () => {
      const { x, y } = await window.middleOf('please');
      await page.keyboard.down(FOR_THE_WINDOW);
      await page.mouse.dblclick(x, y);
      await page.mouse.click(x, y, { button: 'right' });
      await page.keyboard.up(FOR_THE_WINDOW);
      return await page.evaluate<string>('navigator.clipboard.readText()');
    }, SOON).toContain('please');
  });

  it('a path on its screen leads to the file with Ctrl and a click, also after another terminal was in front. The person goes on writing to the agent', async () => {
    const { page } = window;
    await expect.poll(async () => await over('src/a.ts:3'), SOON).toContain(`${WITH_A_CLICK.words} opens ${at('work/src/a.ts')}, line 3`);
    await window.newTerminal({ name: 'second', agent: agent.title });
    await becomes('second', 'idle');
    const places = await window.names();
    const [first, second] = [name, 'second'].map((one) => `Alt+${places.indexOf(one) + 1}`);
    const goTo = async (...keys: readonly (string | undefined)[]): Promise<void> => { for (const key of keys) await page.keyboard.press(key ?? ''); };
    await goTo(first);
    await expect.poll(async () => await over('src/a.ts:3'), SOON).toContain('line 3');
    await pressWithCtrl('src/a.ts:3');
    await expect.poll(openFile, SOON).toBe(at('work/src/a.ts'));
    await expect.poll(async () => await page.locator('g-editor .cm-line.cm-activeLine').innerText(), SOON).toBe('three');
    await reachesTheAgent();
    // Nobody is taken to that line again, away from the agent.
    await goTo(second, first);
    await page.locator('g-editor .cm-content').waitFor(SOON);
    await reachesTheAgent();
    await page.locator('g-editor .cm-content').click();
    expect(await inTheTerminal()).toBe(false);
    await pressWithCtrl('src/a.ts:3');
    await reachesTheAgent();
    await goTo(second, 'Alt+x');
    await expect.poll(async () => await window.names(), SOON).not.toContain('second');
  });

  it('Escape takes the file away that has come from its screen, and the agent works on. It hears neither of that nor of the click, and the next Escape stops it', async () => {
    const { page } = window;
    await handsOf(window, agent, name).write(`order:think for:${agent.title.slice(0, 5)} message:2`);
    await becomes(name, 'working');
    await listen();
    await pressWithCtrl('src/a.ts:3');
    await expect.poll(async () => await page.locator('g-app > footer').innerText(), SOON).toBe('Esc closes the file');
    expect(await openFile()).toBe(at('work/src/a.ts'));
    await page.keyboard.press('Escape');
    expect([await openFile(), await inTheTerminal(), await clicksAndEscape(), await window.kind(name)]).toStrictEqual([null, true, [], 'working']);
    await page.keyboard.press('Escape');
    await becomes(name, 'idle');
    // What was interrupted may be back in its line.
    await wipe('order');
  });

  it('a path that is written where the mouse stands already is found as soon as the mouse moves', async () => {
    const { page } = window;
    await page.keyboard.type('src/a.ts:2');
    await expect.poll(lastWords, SOON).toContain('src/a.ts:2');
    const { x, y } = await window.middleOf('src/a.ts:2');
    await wipe('src');
    await page.mouse.move(x, y - 60);
    await page.mouse.move(x, y);
    // By then it is known that nothing stands there.
    await new Promise((resolve) => { setTimeout(resolve, 500); });
    await page.keyboard.type('src/a.ts:2');
    await expect.poll(async () => await over('src/a.ts:2'), SOON).toContain(`${WITH_A_CLICK.words} opens ${at('work/src/a.ts')}, line 2`);
    await wipe('src');
  });

  it('a path gets into its line with the keys and with the mouse, and nobody has pressed Enter', async () => {
    const { page } = window;
    await page.getByRole('tab', { name: 'All files' }).click();
    if (await inTree(PLAN).count() === 0) await inTree('docs').click();
    await inTree(PLAN).focus();
    await page.keyboard.press('Alt+i');
    await expect.poll(lastWords, SOON).toContain(plain(`"${at(`work/docs/${PLAN}`)}"`));
    await wipe(plain(PLAN));
    if (await inTree('a.ts').count() === 0) await inTree('src').click();
    await inTree('a.ts').dragTo(page.locator('g-screen-view'));
    await expect.poll(lastWords, SOON).toContain(plain(at('work/src/a.ts')));
    await wipe('a.ts');
    expect(await window.kind(name)).toBe('idle');
  });

  it('beside a file in the whole width a reply of 500 signs reaches it, and nothing answers its question', async () => {
    const { page } = window;
    const reply = page.locator('g-reply input');
    const why = async (): Promise<string> => await page.locator('g-reply [role=status]').innerText();
    const say = async (words: string): Promise<void> => { await reply.fill(words); await reply.press('Enter'); };
    await inTree('a.ts').click();
    await page.keyboard.press('Alt+k');
    // The order stands at the end: a reply that is cut brings no answer.
    await say(` order:answer for:${agent.title.slice(0, 5)} message:200`.padStart(500, 'word and '));
    await expect.poll(async () => await reply.inputValue(), SOON).toBe('');
    await page.keyboard.press('Alt+k');
    await expect.poll(async () => await window.screen(), SOON).toContain(`This is the answer for ${agent.title.slice(0, 5)}`);
    await becomes(name, 'idle');
    await page.keyboard.press('Alt+k');
    await say('order:ask for:one message:201');
    await becomes(name, 'waiting');
    await say('y yes 1');
    await expect.poll(why, SOON).toBe('It asks something first.');
    await page.keyboard.press('Alt+j');
    expect(await page.locator('g-files.wide').count()).toBe(0);
    await expect.poll(async () => await window.screen(), SOON).toMatch(agent.question);
    await page.keyboard.press('Alt+i');
    await expect.poll(async () => await page.locator('.notice').innerText(), SOON).toBe('The agent asks something. Answer it in its terminal first.');
    await handsOf(window, agent, name).refuse();
    await becomes(name, 'idle');
    expect([existsSync(at('work/made')), readdirSync(at('work'))]).toStrictEqual([false, ['.git', 'docs', 'src']]);
    // Nobody knows whether the person still means those words now. They would keep the window from closing.
    await page.keyboard.press('Alt+k');
    await expect.poll(why, SOON).toBe('It was stopped. Send this now?');
    await page.locator('g-reply button', { hasText: 'Take it back' }).click();
    await expect.poll(async () => [await reply.isEditable(), await reply.inputValue()], SOON).toStrictEqual([true, 'y yes 1']);
    await reply.fill('');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+f');
  });
});

it.each([[10, 80], [18, 120]])('text %d and the rest %d: a click in the editor meets the word it points at', async (terminalText, rest) => {
  const { page } = window;
  await window.choose(terminalText, rest);
  await page.keyboard.press('Alt+f');
  await page.getByRole('tab', { name: 'All files' }).click();
  if (await inTree('a.ts').count() === 0) await inTree('src').click();
  await inTree('a.ts').click();
  await page.locator('.cm-content').waitFor();
  for (const word of ['three', 'one', 'four']) {
    const { x, y } = await window.middleOf(word, '.cm-content');
    await page.mouse.dblclick(x, y);
    expect(await page.evaluate('document.getSelection().toString()')).toBe(word);
  }
  await page.keyboard.press('Escape');
  await page.keyboard.press('Alt+f');
});
