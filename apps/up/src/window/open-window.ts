import { spawn } from 'node:child_process';
import { forgetTheAccount, freeProfile, inUse, letItPaste, windowArguments } from './browser';
import type { AppWindow } from './window-keeper';

/** A browser that hands its window over does it at its very start. */
const HANDS_OVER_WITHIN_MS = 3000;
const LOOK_EVERY_MS = 200;

export interface Browser {
  readonly browser: string;
  /** For somebody who needs the window another way: a test, or a very sharp screen. */
  readonly extra: readonly string[];
  /** The one of this process, unless it is said. */
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/**
 * Sometimes a browser gives its window to another process of its own and ends, for
 * example right after an update. Then the window is open as long as somebody has its folder.
 *
 * Nobody can tell how that other process ended, so its end counts as a window the person
 * closed. And nobody here can close it: it stays, and its page says that Gripterm is gone.
 */
function whenNobodyHasIt(folder: string, bornAt: number, then: () => void): void {
  const mayStillBeTaken = Date.now() - bornAt < HANDS_OVER_WITHIN_MS;
  if (inUse(folder)) setTimeout(() => { whenNobodyHasIt(folder, 0, then); }, LOOK_EVERY_MS);
  else if (mayStillBeTaken) setTimeout(() => { whenNobodyHasIt(folder, bornAt, then); }, LOOK_EVERY_MS);
  else then();
}

/** Opens the window: a browser without its own face, with a folder of its own under `dataFolder`. */
export function openWindow({ browser, extra, env }: Browser, address: string, dataFolder: string): AppWindow {
  const profile = freeProfile(dataFolder);
  letItPaste(profile.folder);
  void forgetTheAccount(dataFolder);
  const bornAt = Date.now();
  const process = spawn(browser, [...extra, ...windowArguments(address, profile)], { stdio: 'ignore', env });
  return {
    onEnd: (listener) => {
      process.once('error', () => { listener(null); });
      process.once('exit', (code) => {
        if (code === 0) whenNobodyHasIt(profile.folder, bornAt, () => { listener(code); });
        else listener(code);
      });
    },
    close: () => { process.kill(); },
  };
}
