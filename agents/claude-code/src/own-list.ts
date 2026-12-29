import path from 'node:path';
import { type Earlier, samePath } from '@gripterm/core';
import { fileOf, filesAbout, isInProjectOf } from './conversation-file';
import { isOwnCopy } from './own-copy';
import { type Ends, type Line, birthplaceOf, endsOf, homeIn, noteBeside, storyIn, textOf, wordsOf } from './story';

/**
 * Its command line has no list of the conversations of a folder. So they are read as the
 * program reads them itself, and those it does not show are left out here too.
 */
type Env = Readonly<Record<string, string | undefined>>;

const PROGRAMS: ReadonlySet<unknown> = new Set(['sdk-cli', 'sdk-py', 'sdk-ts']);
const SERVICES: ReadonlySet<unknown> = new Set(['daemon', 'daemon-worker']);
/** Said once, and then it does the same for hours. */
const AGAIN_AND_AGAIN = /^\/loop(?: |$)/u;

const isMessage = (line: Line): boolean => 'parentUuid' in line;
const isAnswer = ({ type, isApiErrorMessage, message }: Line): boolean => type === 'assistant' && isApiErrorMessage !== true && typeof (message as Line | undefined)?.stop_reason === 'string';

/** Nobody sits before it: a program has begun it or goes on with it, a service runs it, or it is the helper of another one. */
function isOfNobody({ head, tail }: Ends): boolean {
  const by = ({ entrypoint }: Line): boolean => entrypoint !== undefined;
  const { entrypoint } = head.find(by) ?? tail.findLast(by) ?? {};
  const [first = {}, last = {}] = [head.find(isMessage), tail.findLast(isMessage)];
  const isInside = [first, last].every(({ nestedSession }) => nestedSession === true);
  return PROGRAMS.has(entrypoint) || SERVICES.has(first.sessionKind) || isInside || head[0]?.isSidechain === true;
}

/** It goes on in another file, and nobody has gone on in this one since. */
function goesOnElsewhere({ tail }: Ends, env: Env): boolean {
  const place = tail.findLastIndex(({ type }) => type === 'continued-in');
  const next = place === -1 ? null : fileOf(textOf(tail[place]?.continuedInSessionId) ?? '', env);
  return next !== null && !tail.slice(place).some((line) => isAnswer(line) || wordsOf(line) !== null) && endsOf(next)?.head.some(isMessage) === true;
}

/** The person has put it away, and has not written there since. */
function isPutAway(file: string, { head, tail }: Ends): boolean {
  const { archived, at } = noteBeside(file, 'archived');
  const since = Date.parse(textOf(at) ?? '');
  return archived === true && ![...head, ...tail].some((line) => wordsOf(line) !== null && Date.parse(textOf(line.timestamp) ?? '') > since);
}

/** One that has gone to a copy of the repository finds back from where it was begun, so it stays there. */
function isOf(folder: string, file: string, ends: Ends): boolean {
  const home = homeIn(ends);
  if (home === null) return isInProjectOf(folder, file);
  return samePath(home, folder) || (isOwnCopy(home, folder) && samePath(birthplaceOf(ends) ?? '', folder));
}

const isShown = (file: string, ends: Ends, env: Env): boolean => !isOfNobody(ends) && !isPutAway(file, ends) && !goesOnElsewhere(ends, env);

function read(file: string, folder: string, env: Env): Omit<Earlier, 'at'> | null {
  const ends = endsOf(file);
  if (ends === null || !isOf(folder, file, ends) || !isShown(file, ends, env)) return null;
  const story = storyIn(file, ends, [folder]);
  const name = story.name?.words ?? story.title;
  const called = name ?? story.words;
  if (called === null || AGAIN_AND_AGAIN.test(story.words ?? '')) return null;
  return { id: path.basename(file, '.jsonl'), called, isNamed: name !== null };
}

/** The conversations of a folder, the last one first and no more than `most`. */
export async function ownList(folder: string, env: Env, most: number): Promise<readonly Earlier[]> {
  const found: Earlier[] = [];
  for (const { file, at } of await filesAbout(folder, env)) {
    if (found.length >= most) break;
    const one = read(file, folder, env);
    if (one !== null) found.push({ ...one, at });
    // There may be hundreds of them, and the terminals go on meanwhile.
    await new Promise((resolve) => { setImmediate(resolve); });
  }
  return found;
}
