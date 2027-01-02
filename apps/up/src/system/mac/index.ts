import { realpathSync } from 'node:fs';
import path from 'node:path';
import type { System, Tortoises } from '../system';
import { Elsewhere } from './elsewhere';
import { endTree } from './end-tree';
import { FolderWindow } from './folder-window';
import { isRealGit } from './git';
import { findBrowser, holdsProfile, runsTerminals } from './held';
import { showMessage } from './message';
import { moveTo } from './move';
import { meetingPoint, takePlace } from './only-place';
import { ownEnvironment } from './own-environment';
import { asWritten, diskOf, isWhole, mayLookAt } from './paths';
import { recycle } from './recycle';
import { shortcut } from './shortcut';
import { startBrowser } from './window';

/** They are programs for Windows. */
const NONE: Tortoises = {
  nameFor: async () => await Promise.resolve(null),
  open: async () => await Promise.resolve({ refused: 'There is no such program for a Mac.' }),
  login: async () => await Promise.resolve(null),
};

function oneName(folder: string): string {
  try {
    return realpathSync.native(folder);
  } catch {
    return folder;
  }
}

/** A Mac, as Gripterm needs it. */
export const MAC: System = {
  name: 'mac',
  findBrowser,
  startBrowser,
  holdsProfile,
  // There the program of a window brings it itself.
  toFront: async () => await Promise.resolve(false),

  dataFolder: (_env, home) => path.join(home, 'Library/Application Support/Gripterm'),
  takePlace,
  meetingPoint,

  anyCase: false,
  environment: ownEnvironment,
  endings: () => [''],
  isRealGit,
  ownGroup: true,
  endTree,
  newKeys: () => ({ from: (text) => text }),
  // The keeper waits for them, and then it ends those who are left.
  leavesWithinMs: 9000,
  consoleBuild: () => null,
  runsTerminals,

  mayLookAt,
  oneName,
  diskOf,
  isWhole,
  asWritten,
  openAlone: 0,
  says: {
    wrongName: 'A Mac has no such names: without a / in them.',
    mayNotOpen: 'macOS does not let anybody here open this file. It may be locked against writing.',
    shortcut: 'puts Gripterm among your programs: from there it opens without a console',
    npm: 'npm',
    asAdministrator: 'sudo',
    noGit: 'git is not on this computer. This command brings it: xcode-select --install',
  },
  recycle,
  moveTo,

  showMessage,
  folders: (env) => new FolderWindow(env),
  elsewhere: (env) => new Elsewhere(env),
  tortoises: () => NONE,
  shortcut,
};
