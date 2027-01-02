import type { Address } from '../terminal/address';
import type { Terminal } from '../terminal/terminal';
import { type Desk, change, find } from './desk';
import type { News } from './learn';

/** The person has done something of their own in this terminal. That holds for good, and only at one that an agent has opened somebody wants to know it. */
export const withPart = ({ hadPerson }: Pick<Terminal, 'hadPerson'>): Partial<Terminal> => (hadPerson === false ? { hadPerson: true } : {});

/** Nobody but agents has had to do with it, and no words of the person wait there. Of one from an older program nobody knows that. */
export const isLeftToAgents = ({ hadPerson, toSend = null }: Pick<Terminal, 'hadPerson' | 'toSend'>): boolean => hadPerson === false && toSend === null;

/** They have written there or have begun to, have chosen an answer, or have stopped it. To allow a command, to trust a folder or to give a name is none of that. */
function isOfThePerson(news: News): boolean {
  switch (news.kind) {
    case 'answered':
    case 'took-part': return true;
    case 'line': return news.isBegun;
    case 'turn-over': return news.how === 'stopped';
    default: return false;
  }
}

/** The desk that knows of it. The very same when this news says nothing of that, or when it was known. */
export function withPartOf(desk: Desk, address: Address, news: News): Desk {
  const terminal = isOfThePerson(news) ? find(desk, address) : undefined;
  return terminal?.hadPerson === false ? change(desk, address, withPart(terminal)) : desk;
}
