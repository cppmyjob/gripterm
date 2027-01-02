import { spawn } from 'node:child_process';
import type { AppWindow } from '../../window/window-keeper';
import type { BrowserStart } from '../system';
import { holdsProfile } from './held';

/** A browser that hands its window over does it at its very start. */
const HANDS_OVER_WITHIN_MS = 3000;
const LOOK_EVERY_MS = 200;

/**
 * Sometimes a browser gives its window to another process of its own and ends, for
 * example right after an update. Then the window is open as long as somebody has its folder.
 *
 * Nobody can tell how that other process ended, so its end counts as a window the person
 * closed. And nobody here can close it: it stays, and its page says that Gripterm is gone.
 */
function whenNobodyHasIt(folder: string, bornAt: number, then: () => void): void {
  const mayStillBeTaken = Date.now() - bornAt < HANDS_OVER_WITHIN_MS;
  if (holdsProfile(folder)) setTimeout(() => { whenNobodyHasIt(folder, 0, then); }, LOOK_EVERY_MS);
  else if (mayStillBeTaken) setTimeout(() => { whenNobodyHasIt(folder, bornAt, then); }, LOOK_EVERY_MS);
  else then();
}

/** The browser ends with its last window. */
export function startBrowser({ browser, args, env, folder }: BrowserStart): AppWindow {
  const bornAt = Date.now();
  const process = spawn(browser, [...args], { stdio: 'ignore', env });
  return {
    onEnd: (listener) => {
      process.once('error', () => { listener(null); });
      process.once('exit', (code) => {
        if (code === 0) whenNobodyHasIt(folder, bornAt, () => { listener(code); });
        else listener(code);
      });
    },
    close: () => { process.kill(); },
    comes: async () => await Promise.resolve(process.pid ?? false),
  };
}
