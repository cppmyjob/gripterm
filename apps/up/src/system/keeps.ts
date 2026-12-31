import * as ofAMac from './mac/keep';

/** How the keeper of a terminal ends what runs there, where a console takes nobody along when it goes. Null where it does. The keeper is a process of its own and takes no more of a system than this. */
export const keeps: Pick<typeof ofAMac, 'endConsole' | 'stayUntilTold'> | null = process.platform === 'darwin' ? ofAMac : null;
