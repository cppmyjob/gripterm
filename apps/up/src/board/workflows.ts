import type { Lane } from '@gripterm/core';
import { LooksAfter } from '../storage/looks-after';

/** Looks after the files of the workflows, whether the board is open or not: the agents hear of the stages too. */
export class Workflows extends LooksAfter<Lane> {}
