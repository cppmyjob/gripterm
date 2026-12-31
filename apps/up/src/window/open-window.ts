import { here } from '../system/here';
import { freeProfile, prepare, windowArguments } from './browser';
import type { AppWindow } from './window-keeper';

export interface Browser {
  readonly browser: string;
  /** For somebody who needs the window another way: a test, or a very sharp screen. */
  readonly extra: readonly string[];
  /** The one of this process, unless it is said. */
  readonly env?: Readonly<Record<string, string | undefined>>;
}

/** Opens the window: a browser without its own face, with a folder of its own under `dataFolder`. */
export function openWindow({ browser, extra, env }: Browser, address: string, dataFolder: string): AppWindow {
  const profile = freeProfile(dataFolder);
  prepare(profile.folder);
  return here.startBrowser({ browser, args: [...extra, ...windowArguments(address, profile)], env, folder: profile.folder, address });
}
