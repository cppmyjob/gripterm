import { createHash } from 'node:crypto';
import { release } from 'node:os';
import path from 'node:path';
import type { System } from '../system';
import { Keys } from './as-keys';
import { Elsewhere } from './elsewhere';
import { endTree } from './end-tree';
import { FolderWindow } from './folder-window';
import { findBrowser, holdsProfile, runsTerminals } from './held';
import { showMessage } from './message';
import { moveTo } from './move';
import { asWritten, driveOf, isWhole, mayLookAt } from './paths';
import { recycle } from './recycle';
import { shortcut } from './shortcut';
import { Tortoises } from './tortoise';

const NAME_LENGTH = 16;
const USUAL_ENDINGS = '.COM;.EXE;.BAT;.CMD';
/** Nobody else can open the file meanwhile. Node knows the way and has no name for it (libuv, UV_FS_O_EXLOCK). */
const EXCLUSIVE_BIT = 28;

/** Windows, as Gripterm needs it. */
export const WINDOWS: System = {
  findBrowser,
  holdsProfile,

  dataFolder: ({ LOCALAPPDATA: local }, home) => (local === undefined ? path.join(home, '.gripterm-up') : path.join(local, 'Gripterm')),
  meetingPoint: (folder) => `\\\\.\\pipe\\gripterm-${createHash('sha256').update(folder.toLowerCase()).digest('hex').slice(0, NAME_LENGTH)}`,

  anyCase: true,
  endings: (env) => (Object.entries(env).find(([name]) => name.toUpperCase() === 'PATHEXT')?.[1] ?? USUAL_ENDINGS).split(';').filter((ending) => ending !== ''),
  endTree,
  newKeys: () => new Keys(),
  consoleBuild: () => Number(release().split('.')[2]),
  runsTerminals,

  mayLookAt,
  diskOf: driveOf,
  isWhole,
  asWritten,
  openAlone: 2 ** EXCLUSIVE_BIT,
  says: {
    wrongName: 'Windows has no such names: without < > : " | ? * and without a point or a space at the end.',
    mayNotOpen: 'Windows does not let anybody here open this file. It may be locked against writing.',
  },
  recycle,
  moveTo,

  showMessage,
  folders: (env, icon) => new FolderWindow(env, icon),
  elsewhere: (env) => new Elsewhere(env),
  tortoises: (env) => new Tortoises(env),
  shortcut,
};
