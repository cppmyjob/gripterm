import { spawn } from 'node:child_process';
import { freeProfile, windowArguments } from './browser';
import type { AppWindow } from './window-keeper';

export interface Browser {
  readonly browser: string;
  /** For somebody who needs the window another way: a test, or a very sharp screen. */
  readonly extra: readonly string[];
}

/** Opens the window: a browser without its own face, with a folder of its own under `dataFolder`. */
export function openWindow({ browser, extra }: Browser, address: string, dataFolder: string): AppWindow {
  const process = spawn(browser, [...extra, ...windowArguments(address, freeProfile(dataFolder))], { stdio: 'ignore' });
  return {
    onEnd: (listener) => { process.once('exit', listener).once('error', () => { listener(null); }); },
    close: () => { process.kill(); },
  };
}
