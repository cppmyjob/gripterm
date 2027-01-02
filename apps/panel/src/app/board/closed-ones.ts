import { type Card, isOnlyClosed } from './cards';

/** So many closed cards are seen at a stage: those that the person had to do with the last. */
const SEEN = 3;

const restsFor = ({ closed }: Card): number => closed?.lastMs ?? closed?.forMs ?? 0;
/** Nobody is waited for there. Where somebody is the card says so, however old it is, and what is for later is there to be seen. */
const canLieThere = (card: Card): boolean => isOnlyClosed(card) && card.awaits.length === 0;

/** Those of one stage that lie behind a line, so that the board does not grow with every work that is over. The one in the hands of the person never does. */
export const oldOnes = (cards: readonly Card[], outlined: number | null): ReadonlySet<Card> => new Set(cards.filter(canLieThere).toSorted((one, other) => restsFor(one) - restsFor(other)).slice(SEEN).filter(({ number }) => number !== outlined));
