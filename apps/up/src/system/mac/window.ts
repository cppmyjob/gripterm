import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';
import { writeWhole } from '../../storage/whole-file';
import type { AppWindow } from '../../window/window-keeper';
import type { BrowserStart } from '../system';
import { toFront } from './to-front';

/** The browser hears here, and there it speaks. Nobody else on this computer can. */
const PIPES = { hears: 3, speaks: 4 };
const END_OF_A_LETTER = '\0';
const WATCH = { method: 'Target.setDiscoverTargets', params: { discover: true } };
/** A window that lies in the Dock comes out of it. */
const show = (targetId: string): Question => ({ method: 'Target.activateTarget', params: { targetId } });

interface Question {
  readonly method: string;
  readonly params: object;
}

interface Letter {
  readonly method?: string;
  readonly params?: { readonly targetId?: string; readonly targetInfo?: { readonly targetId: string; readonly type: string; readonly url: string } };
}

/** Reads what the browser says, letter by letter. */
function letters(from: Readable, hear: (letter: Letter) => void): void {
  let rest = '';
  from.on('data', (piece: Buffer) => {
    const parts = `${rest}${piece.toString()}`.split(END_OF_A_LETTER);
    rest = parts.pop() ?? '';
    for (const part of parts) hear(JSON.parse(part) as Letter);
  });
}

/** Pressed for a moment, Cmd+Q would only bring the words that it has to be held. When an agent is busy our page asks anyway. */
function quitsAtOnce(folder: string): void {
  const file = path.join(folder, 'Local State');
  try {
    const before = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) as { readonly browser?: object } : {};
    writeWhole(file, JSON.stringify({ ...before, browser: { ...before.browser, confirm_to_quit: false } }));
  } catch {
    // It is the file of the browser. When it cannot be read or written, the keys have to be held.
  }
}

/**
 * On a Mac the browser lives on when its window is closed. So it is asked: over a line between
 * the two of them alone it says when our page is gone. A page that is loaded again, or has
 * fallen, is still there. When the browser itself falls it says nothing, and then the person
 * has not closed the window. When this program goes, the line goes with it and so does the
 * browser.
 */
export function startBrowser({ browser, args, env, folder, address }: BrowserStart): AppWindow {
  quitsAtOnce(folder);
  const program = spawn(browser, [...args, '--remote-debugging-pipe'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], env });
  const [into, from] = [program.stdio[PIPES.hears] as Writable, program.stdio[PIPES.speaks] as Readable];
  const [page] = address.split('#');
  let ours: string | null = null;
  let isClosed = false;
  letters(from, ({ method, params: { targetId, targetInfo } = {} }) => {
    if (method === 'Target.targetCreated' && targetInfo?.type === 'page' && targetInfo.url.startsWith(page ?? '')) ours ??= targetInfo.targetId;
    if (method !== 'Target.targetDestroyed' || targetId !== ours) return;
    isClosed = true;
    program.kill();
  });
  let asked = 0;
  const ask = (question: Question): void => {
    asked += 1;
    into.write(`${JSON.stringify({ id: asked, ...question })}${END_OF_A_LETTER}`);
  };
  // It may be gone already, or may never have been there.
  into.on('error', () => undefined);
  ask(WATCH);
  return {
    onEnd: (listener) => {
      program.once('error', () => { listener(null); });
      program.once('exit', () => { listener(isClosed ? 0 : null); });
    },
    close: () => { program.kill(); },
    comes: async () => {
      if (ours === null || program.pid === undefined) return false;
      ask(show(ours));
      return await toFront(program.pid);
    },
    // A company may have forbidden that line.
    saysNothing: () => ours === null,
  };
}
