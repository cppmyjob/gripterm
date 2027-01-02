import path from 'node:path';
import { type Lane, asFile, inFolderOrder, isSameName, laneOf } from '@gripterm/core';
import { OwnFiles } from '../storage/own-files';

/** The workflows of the person, each in a file of its own. */
export class WorkflowFiles extends OwnFiles<Lane> {
  constructor(data: string) {
    super({
      folder: path.join(data, 'workflows'), order: inFolderOrder, isSameName,
      read: (id, text, before) => laneOf(id, text, before),
      unread: (id, why, before) => ({ id, workflow: before?.workflow ?? null, wrong: { why, line: null } }),
      textOf: ({ workflow }) => (workflow === null ? null : asFile(workflow)),
      says: {
        isAnother: 'This file was changed meanwhile. The board shows it now: do it once more.', isTaken: 'There is a file with this name already. The board shows it now: do it once more.',
        isGone: 'This workflow is not here any more.', isTooLarge: 'This file is too large for a workflow.',
      },
    });
  }
}
