import { type ChildProcess, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { type Browser, type Page, chromium } from 'playwright-core';
import { afterEach } from 'vitest';
import { keysHere } from './this-system.ts';
import { onDesktop } from './unseen-desktop.ts';

const PROGRAM = path.join(import.meta.dirname, '../apps/up/dist/gripterm.mjs');
/** The first browsers of a computer take longer than ten seconds when six of them start at once. */
const OPENS_WITHIN_MS = 60_000;
const TRIES = 800;
const PAUSE_MS = 50;
const ANSWERS_WITHIN_MS = 2000;
const CONNECTS_WITHIN_MS = 10_000;
const STEP_OF_THE_REST = 10;
/** So much of its end tells how the agents have come to where they are. */
const LINES_OF_THE_LOG = 40;

interface Where {
  /** The data folder of the program. Never the one of the person. */
  readonly data: string;
  /** Where the program is started, and with it every new terminal. */
  readonly folder: string;
  readonly env: Readonly<Record<string, string>>;
  /** Another copy of the program than the one that was built here, as a person would write it in a console. */
  readonly command?: string;
  /** The name of a desktop nobody sees. The window is a real one there. */
  readonly desktop?: string;
}

interface Place {
  readonly x: number;
  readonly y: number;
}

interface NewTerminal {
  readonly name: string;
  readonly agent: string;
  readonly folder?: string;
}

/**
 * An unseen browser has the clipboard of the computer all the same, and what the person
 * has copied there is theirs. In a test the page keeps for itself what it copies.
 */
const OWN_CLIPBOARD = `(() => {
  let text = '';
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (words) => { text = words; }, readText: async () => text } });
})()`;

const pause = async (ms: number): Promise<void> => { await new Promise((resolve) => { setTimeout(resolve, ms); }); };

/** The browser writes down where it listens. */
function addressOf(data: string): string {
  const [port] = readFileSync(path.join(data, 'browser/DevToolsActivePort'), 'utf8').split('\n');
  return `http://127.0.0.1:${port}`;
}

async function browserOf(data: string): Promise<Browser> {
  for (const began = Date.now(); ;) {
    try {
      return await chromium.connectOverCDP(addressOf(data), { timeout: CONNECTS_WITHIN_MS });
    } catch (error) {
      if (Date.now() - began > OPENS_WITHIN_MS) throw error;
      await pause(PAUSE_MS);
    }
  }
}

/** One that stands still says nothing by itself. */
async function inTime<What>(what: Promise<What>): Promise<What> {
  let late: ReturnType<typeof setTimeout> | undefined;
  const gone = new Promise<never>((_resolve, reject) => { late = setTimeout(() => { reject(new Error('Nobody waits any longer.')); }, OPENS_WITHIN_MS + OPENS_WITHIN_MS); });
  return await Promise.race([what, gone]).finally(() => { clearTimeout(late); });
}

/**
 * The program as a person has it: built, started with one command, its window open.
 *
 * Nobody sees the window and it never takes the keyboard away. What a person would
 * do in it is done here through the browser.
 */
export class OpenedWindow {
  /** All that are open now. */
  private static readonly _all = new Set<OpenedWindow>();
  /** What the program wrote into its console. */
  public said = '';
  /** When the window was gone. */
  public closedAt = 0;
  public readonly page: Page;
  private readonly _program: ChildProcess;
  private readonly _browser: Browser;
  private readonly _data: string;
  private readonly _ended: Promise<number | null>;

  /** `said` is what the program has said until now. */
  private constructor(program: ChildProcess, browser: Browser, { page, data, said }: { readonly page: Page; readonly data: string; readonly said: string }) {
    this._program = program;
    this.said = said;
    this._data = data;
    this._browser = browser;
    this.page = page;
    // A Mac has other keys for the same things.
    const press = page.keyboard.press.bind(page.keyboard);
    page.keyboard.press = async (keys, options) => { await press(keysHere(keys), options); };
    this._ended = new Promise((resolve) => { program.once('exit', resolve); });
    OpenedWindow._all.add(this);
    for (const output of [program.stdout, program.stderr]) output?.on('data', (text: Buffer) => { this.said += text.toString(); });
  }

  public get pid(): number {
    return this._program.pid ?? 0;
  }

  /** What a person would see in each of them now. */
  public static async allOfThem(): Promise<string> {
    return (await Promise.all([...OpenedWindow._all].map(async (one) => await one._looks()))).join('\n');
  }

  public static async open({ data, folder, env, command, desktop }: Where): Promise<OpenedWindow> {
    const around = { cwd: folder, windowsHide: true, env: { ...env, INIT_CWD: folder, GRIPTERM_HOME: data, GRIPTERM_WINDOW_ARGS: `${desktop === undefined ? '--headless=new ' : ''}--remote-debugging-port=0` } };
    const here = desktop === undefined ? { file: process.execPath, args: [PROGRAM, 'up'] } : onDesktop(desktop, `"${process.execPath}" "${PROGRAM}" up`);
    const program = command === undefined ? spawn(here.file, here.args, around) : spawn(`${command} up`, { ...around, shell: true });
    let [said, step] = ['', 'its browser does not answer'];
    for (const output of [program.stdout, program.stderr]) output.on('data', (text: Buffer) => { said += text.toString(); });
    const opens = async (): Promise<OpenedWindow> => {
      const browser = await browserOf(data);
      const [page] = browser.contexts()[0]?.pages() ?? [];
      if (page === undefined) throw new Error('The window has no page.');
      step = 'its page does not show the list';
      await page.locator('g-terminal-list').waitFor();
      step = 'its page does nothing any more';
      await page.addInitScript({ content: OWN_CLIPBOARD });
      await page.evaluate(OWN_CLIPBOARD);
      return new OpenedWindow(program, browser, { page, data, said });
    };
    try {
      return await inTime(opens());
    } catch (cause) {
      const end = program.exitCode === null ? 'not ended' : `ended with ${program.exitCode}`;
      program.kill();
      throw new Error(`The window is not open: ${step}. The program has ${end} and has said: ${said}`, { cause });
    }
  }

  public async newTerminal({ name, agent, folder }: NewTerminal): Promise<void> {
    const form = this.page.locator('g-new-terminal');
    if (!await form.isVisible()) await this.page.keyboard.press('Alt+n');
    await form.locator('[name=name]').fill(name);
    await form.getByLabel(agent, { exact: true }).click();
    if (folder !== undefined) await form.locator('[name=folder]').fill(folder);
    await form.getByRole('button', { name: 'Start' }).click();
    await form.waitFor({ state: 'detached' });
  }

  /** What a terminal is doing, by the list. */
  public async kind(name: string): Promise<string | null> {
    return await this.page.locator('g-terminal-list li button', { has: this.page.getByText(name, { exact: true }) }).getAttribute('data-state');
  }

  /** What the list says of a terminal, and the words of its agent below the name; null when there are none. */
  public async says(name: string): Promise<{ readonly word: string; readonly words: string | null }> {
    const row = this.page.locator('g-terminal-list li button', { has: this.page.locator('.name').getByText(name, { exact: true }) });
    return { word: await row.locator('.state').innerText(), words: (await row.locator('.words').allInnerTexts())[0] ?? null };
  }

  /** Who is in the list, from the top. */
  public async names(): Promise<readonly string[]> {
    return await this.page.locator('g-terminal-list .name').allInnerTexts();
  }

  /** What is on the terminal in front. */
  public async screen(): Promise<string> {
    return (await this.page.locator('.xterm-rows').innerText()).replaceAll('\u00A0', ' ');
  }

  /** The middle of these words on the terminal in front, or in another part of the page. */
  public async middleOf(words: string, part = '.xterm-rows'): Promise<Place> {
    return await this.page.evaluate<Place>(`(() => {
      const texts = document.createTreeWalker(document.querySelector(${JSON.stringify(part)}), NodeFilter.SHOW_TEXT);
      while (texts.nextNode()) {
        const from = texts.currentNode.data.replaceAll('\\u00A0', ' ').lastIndexOf(${JSON.stringify(words)});
        if (from < 0) continue;
        const range = document.createRange();
        range.setStart(texts.currentNode, from);
        range.setEnd(texts.currentNode, from + ${words.length});
        const { x, y, width, height } = range.getBoundingClientRect();
        return { x: x + width / 2, y: y + height / 2 };
      }
      throw new Error('It is not there: ' + ${JSON.stringify(words)});
    })()`);
  }

  /** How big the text of the terminals is and everything else, by the settings. */
  public async sizes(): Promise<readonly string[]> {
    return await this.page.locator('g-settings output').allInnerTexts();
  }

  /** Turns both sizes with the buttons a person has, from where they stand to where they are wanted. */
  public async choose(terminalText: number, rest: number): Promise<void> {
    await this.page.keyboard.press('Control+,');
    const [text = 0, all = 0] = (await this.sizes()).map((size) => Number.parseInt(size, 10));
    for (const [name, steps] of [['Terminal text', terminalText - text], ['List and buttons', (rest - all) / STEP_OF_THE_REST]] as const) {
      const button = this.page.getByRole('button', { name: `${name}: ${steps > 0 ? 'larger' : 'smaller'}` });
      for (let step = 0; step < Math.abs(steps); step += 1) await button.click();
    }
    const wanted = `${terminalText} px ${rest} %`;
    for (let look = 0; look < TRIES && (await this.sizes()).join(' ') !== wanted; look += 1) await pause(PAUSE_MS);
    if ((await this.sizes()).join(' ') !== wanted) throw new Error(`The sizes are ${(await this.sizes()).join(' ')} and not ${wanted}.`);
    await this.page.keyboard.press('Escape');
  }

  /** Whether the browser is there. Asked of itself: the news of its end may be late on a busy computer. One that is dying may take the question and never answer: then nobody knows, and it has to be asked again. */
  public async isThere(): Promise<boolean> {
    return await fetch(`${addressOf(this._data)}/json/version`, { signal: AbortSignal.timeout(ANSWERS_WITHIN_MS) }).then(() => true, (error: unknown) => (error as Error).name === 'TimeoutError');
  }

  /** Closes the window as a person does. When the browser asks, the answer is `sure`. Tells whether it asked and how the program ended. */
  public async close(sure = true): Promise<{ readonly asked: boolean; readonly code: number | null }> {
    let asked = false;
    this.page.once('dialog', (dialog) => { asked = true; void (sure ? dialog.accept() : dialog.dismiss()); });
    const closed = new Promise<boolean>((resolve) => {
      this.page.once('close', () => {
        this.closedAt = Date.now();
        resolve(true);
      });
    });
    await this.page.close({ runBeforeUnload: true });
    if (!await Promise.race([closed, pause(PAUSE_MS * PAUSE_MS).then(() => false)])) return { asked, code: null };
    // A browser without a window does not end with its last page, as one with a window does.
    await this._closeBrowser().catch(() => undefined);
    const code = await this._ended;
    OpenedWindow._all.delete(this);
    return { asked, code };
  }

  /** Whatever has happened, nothing stays behind: a window outlives a program that was killed. */
  public async end(): Promise<void> {
    OpenedWindow._all.delete(this);
    if (this._program.exitCode === null) this._program.kill();
    await this._ended;
    // It may be going at this very moment.
    await this._closeBrowser().catch(() => undefined);
  }

  private async _looks(): Promise<string> {
    const parts = async (name: string): Promise<string> => JSON.stringify(await this.page.locator(name).allInnerTexts());
    const log = readFileSync(path.join(this._data, 'log.txt'), 'utf8').trimEnd().split('\n').slice(-LINES_OF_THE_LOG).join('\n');
    return `The list: ${await parts('g-terminal-list li')}. The cards: ${await parts('g-board g-card')}. It says: ${await parts('[role=alert], [role=status]')}. The terminal in front:\n${await this.screen()}\nThe end of the log:\n${log}`;
  }

  private async _closeBrowser(): Promise<void> {
    if (this._browser.isConnected()) await (await this._browser.newBrowserCDPSession()).send('Browser.close');
  }
}

// Nobody can look at the computers of GitHub. So a trial that has failed says itself what stands there.
afterEach(async ({ task }) => { if (task.result?.state === 'fail') throw new Error(await OpenedWindow.allOfThem()); });
