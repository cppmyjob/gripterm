import { asWords } from '../command/first-words';
import { type Located, Unfit, type Wrong, readJson, wrongOf } from './json';

/** One step of the work, as the person has described it. */
export interface Stage {
  /** Given once. By that a terminal knows its stage, whatever it is called later. */
  readonly id: string;
  readonly name: string;
  /** What the agent is told when the person wants that; empty when there is nothing to say. */
  readonly say: string;
  /** The work may go past it. */
  readonly optional: boolean;
  /** After it the work goes back to the stage with this number, as after fixes to the review. It may be gone. */
  readonly backTo: string | null;
  /** Whoever comes here for the time with this number has come too often. */
  readonly tooOften: number | null;
  /** No agent goes on from here without a word of the person. */
  readonly askMe: boolean;
  /** Who takes part here beside the person, and what they do. */
  readonly with: Readonly<Record<string, string>>;
  /** What the file says besides. Another program may know it. */
  readonly more: Readonly<Record<string, unknown>>;
}

export interface Workflow {
  readonly name: string;
  /** Agents may say at which stage they are. */
  readonly agentsMove: boolean;
  /** Whose turn it may be beside that of the person: each has a column. */
  readonly people: readonly string[];
  /** Of the columns that somebody has made wider or narrower, in pixels. */
  readonly widths: Readonly<Record<string, number>>;
  readonly stages: readonly Stage[];
  readonly more: Readonly<Record<string, unknown>>;
}

/** The only form of the file there is so far. */
const VERSION = 1;
/** More than that nobody sees at once. */
export const MOST_STAGES = 24;
export const MOST_PEOPLE = 12;
const TOO_MANY = `At most ${MOST_PEOPLE} people take part.`;
export const LONGEST_NAME = 48;
/** What is sent to an agent from outside of its terminal is one line, and no longer than this. */
export const LONGEST_LINE = 500;
const OFTEN = { least: 2, most: 99 };
/** No screen is wider, and a wild number would not even get into a letter. */
const WIDEST = 10_000;

/** The words of a person as somebody sees them, when they are one line with something in it; or why not. */
export function oneLine(text: string, what: string, most: number): { readonly words: string } | { readonly refused: string } {
  const read = asWords(text);
  if ('refused' in read) return read;
  if (/\p{Cc}/u.test(read.words)) return { refused: `${what} has to be one line.` };
  return read.words.length > most ? { refused: `${what} has at most ${most} signs.` } : read;
}

/** On the way from the one stage to the other lies one that nobody leaves without the person. Back nobody is asked, and neither is one whose own stage is gone. */
export function asksOnTheWay({ stages }: Workflow, from: string, to: string): boolean {
  const [here, there] = [from, to].map((stage) => stages.findIndex(({ id }) => isSameName(id, stage)));
  return here !== undefined && there !== undefined && here !== -1 && stages.slice(here, Math.max(here, there)).some(({ askMe }) => askMe);
}

const unfit = (why: string, { line }: Located): Unfit => new Unfit({ why, line });

type Is<Thing> = (value: unknown) => value is Thing;
const isText: Is<string> = (value) => typeof value === 'string';
const isYesOrNo: Is<boolean> = (value) => typeof value === 'boolean';
const isList: Is<readonly unknown[]> = (value) => Array.isArray(value);
const isRecord: Is<Readonly<Record<string, unknown>>> = (value): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isOften: Is<number> = (value): value is number => Number.isInteger(value) && Number(value) >= OFTEN.least && Number(value) <= OFTEN.most;
const isWidth: Is<number> = (value): value is number => typeof value === 'number' && value >= 1 && value <= WIDEST;

/** A field that has to be so, or is not there at all. */
function field<Thing, Usual>(of: Located, name: string, { is, as }: { readonly is: Is<Thing>; readonly as: string }, usual: Usual): Thing | Usual {
  const found = of.inside.get(name);
  if (found === undefined || found.value === null) return usual;
  if (!is(found.value)) throw unfit(`"${name}" has to be ${as}.`, found);
  return found.value;
}
const A_TEXT = { is: isText, as: 'words in quotation marks' };
const YES_OR_NO = { is: isYesOrNo, as: 'true or false' };
const FIELDS = { is: isRecord, as: 'something in curly brackets' };

const partsOf = (of: Located, name: string): readonly (readonly [string, Located])[] => [...of.inside.get(name)?.inside ?? []];

function lineIn(place: Located, text: string, { what, most }: { readonly what: string; readonly most: number }): string {
  const read = oneLine(text, what, most);
  if ('refused' in read) throw unfit(read.refused, place);
  return read.words;
}
function doesIn(place: Located): string {
  if (place.value !== null && !isText(place.value)) throw unfit('What somebody does at a stage has to be words in quotation marks.', place);
  return lineIn(place, place.value ?? '', { what: 'What somebody does at a stage', most: LONGEST_LINE });
}
function nameIn(place: Located, text: string, what: string): string {
  const name = lineIn(place, text, { what, most: LONGEST_NAME });
  if (name === '') throw unfit(`${what} is missing.`, place);
  return name;
}

/** What the file says beside the fields we know. */
const unknownIn = ({ inside }: Located, ...known: readonly string[]): Readonly<Record<string, unknown>> => Object.fromEntries([...inside].filter(([name]) => !known.includes(name)).map(([name, { value }]) => [name, value]));

/** A letter with a sign above it is written in two ways, and the names of files on a Mac come in the other one. */
export const plain = (text: string): string => text.normalize('NFC').toLowerCase();
/** Nobody types a name twice in the same way, so large letters make no difference. */
export const isSameName = (one: string, other: string): boolean => plain(one) === plain(other);

/** The first that is there already, with its place in the list. */
function twinIn(all: readonly string[]): number {
  return all.findIndex((one, place) => all.slice(0, place).some((before) => isSameName(before, one)));
}
function eachIsOther(places: readonly Located[], all: readonly string[], why: (name: string) => string): void {
  const twin = twinIn(all);
  const [place, name] = [places[twin], all[twin]];
  if (place !== undefined && name !== undefined) throw unfit(why(name), place);
}

const SOMEBODY = 'The name of somebody who takes part';
const TWICE = (name: string): string => `"${name}" is there twice.`;

function withIn(place: Located): Readonly<Record<string, string>> {
  field(place, 'with', FIELDS, {});
  const all = partsOf(place, 'with');
  const [names, places] = [all.map(([who, does]) => nameIn(does, who, SOMEBODY)), all.map(([, does]) => does)];
  eachIsOther(places, names, TWICE);
  return Object.fromEntries(places.map((does, at) => [names[at] ?? '', doesIn(does)]));
}

type Half = Omit<Stage, 'id'> & { readonly id: string | null };

function stageIn(place: Located): Half {
  if (typeof place.value === 'string') return { id: null, name: nameIn(place, place.value, 'The name of a stage'), say: '', optional: false, backTo: null, tooOften: null, askMe: false, with: {}, more: {} };
  if (!isRecord(place.value)) throw unfit('A stage has to be a name in quotation marks, or something in curly brackets.', place);
  const id = field(place, 'id', A_TEXT, '');
  return {
    id: id === '' ? null : id,
    name: nameIn(place.inside.get('name') ?? place, field(place, 'name', A_TEXT, ''), 'The name of a stage'),
    say: lineIn(place.inside.get('say') ?? place, field(place, 'say', A_TEXT, ''), { what: 'What an agent is told', most: LONGEST_LINE }),
    optional: field(place, 'optional', YES_OR_NO, false),
    backTo: field(place, 'backTo', A_TEXT, null),
    tooOften: field(place, 'tooOften', { is: isOften, as: `a number from ${OFTEN.least} to ${OFTEN.most}` }, null),
    askMe: field(place, 'askMe', YES_OR_NO, false),
    with: withIn(place),
    more: unknownIn(place, 'id', 'name', 'say', 'optional', 'backTo', 'tooOften', 'askMe', 'with'),
  };
}

/** One without a number of its own is known by its name, as long as nobody changes that. It gets this for its number when it is changed on the board. */
function numbered(halves: readonly Half[]): readonly Stage[] {
  const given = halves.flatMap(({ id }) => (id === null ? [] : [plain(id)]));
  const names = halves.flatMap(({ id, name }) => (id === null ? [plain(name)] : []));
  const free = (name: string): string => {
    if (!given.includes(plain(name))) return plain(name);
    for (let more = 2; ; more += 1) if (![...given, ...names].includes(`${plain(name)} ${more}`)) return `${plain(name)} ${more}`;
  };
  return halves.map((half) => ({ ...half, id: half.id ?? free(half.name) }));
}

/** Names that are written in another way than where they were given. */
function asGiven(stages: readonly Stage[], people: readonly string[]): readonly Stage[] {
  const given = (name: string, all: readonly string[]): string => all.find((one) => isSameName(one, name)) ?? name;
  return stages.map((stage) => ({
    ...stage, backTo: stage.backTo === null ? null : given(stage.backTo, stages.map(({ id }) => id)),
    with: Object.fromEntries(Object.entries(stage.with).map(([who, does]) => [given(who, people), does])),
  }));
}

function stagesIn(all: Located): readonly Stage[] {
  field(all, 'stages', { is: isList, as: 'a list in square brackets' }, []);
  const places = partsOf(all, 'stages').map(([, place]) => place);
  const whole = all.inside.get('stages') ?? all;
  if (places.length === 0) throw unfit('There is no stage in "stages".', whole);
  if (places.length > MOST_STAGES) throw unfit(`There are at most ${MOST_STAGES} stages.`, places[MOST_STAGES] ?? whole);
  const halves = places.map(stageIn);
  eachIsOther(places, halves.map(({ name }) => name), (name) => `Two stages are called "${name}".`);
  eachIsOther(places, halves.map(({ id }, place) => id ?? `${place}\n`), (id) => `Two stages have the id "${id}".`);
  return numbered(halves);
}

function peopleIn(all: Located): readonly string[] {
  field(all, 'people', { is: isList, as: 'a list in square brackets' }, []);
  const places = partsOf(all, 'people').map(([, place]) => place);
  if (places.length > MOST_PEOPLE) throw unfit(TOO_MANY, places[MOST_PEOPLE] ?? all);
  const people = places.map((place) => nameIn(place, isText(place.value) ? place.value : '', SOMEBODY));
  eachIsOther(places, people, TWICE);
  return people;
}

function widthsIn(all: Located): Readonly<Record<string, number>> {
  field(all, 'widths', FIELDS, {});
  return Object.fromEntries(partsOf(all, 'widths').map(([column, place]) => {
    if (!isWidth(place.value)) throw unfit(`How wide a column is has to be a number from 1 to ${WIDEST}.`, place);
    return [column, Math.round(place.value)];
  }));
}

/** Whoever does something at a stage takes part, also when the list does not say so: nobody would see it otherwise. */
function everybody(all: Located, people: readonly string[], stages: readonly Stage[]): readonly string[] {
  const together = stages.flatMap((stage) => Object.keys(stage.with)).reduce((known, who) => (known.some((one) => isSameName(one, who)) ? known : [...known, who]), people);
  if (together.length > MOST_PEOPLE) throw unfit(TOO_MANY, all.inside.get('stages') ?? all);
  return together;
}

function checked(all: Located, called: string): Workflow {
  if (!isRecord(all.value)) throw unfit('A workflow has to be something in curly brackets, with a list called "stages" in it.', all);
  field(all, 'version', { is: (value): value is number => value === VERSION, as: `${VERSION}, or the file is from a newer Gripterm` }, VERSION);
  const named = peopleIn(all);
  const stages = stagesIn(all);
  const people = everybody(all, named, stages);
  return {
    name: nameIn(all.inside.get('name') ?? all, field(all, 'name', A_TEXT, called.slice(0, LONGEST_NAME)), 'The name of the workflow'),
    agentsMove: field(all, 'agentsMove', YES_OR_NO, true),
    people, widths: widthsIn(all), stages: asGiven(stages, people),
    more: unknownIn(all, 'version', 'name', 'agentsMove', 'people', 'widths', 'stages'),
  };
}

/** What a file says of a workflow, or why nobody can read it. A file without a name is called as it is. */
export function workflowIn(text: string, called: string): { readonly workflow: Workflow } | { readonly wrong: Wrong } {
  if (text.trim() === '') return { wrong: { why: 'This file is empty.', line: null } };
  const read = readJson(text);
  if ('wrong' in read) return read;
  try {
    return { workflow: checked(read, called) };
  } catch (error) {
    return { wrong: wrongOf(error) };
  }
}

/** Only what is not as usual, so that somebody can read the file. */
const stageAsKept = ({ id, name, say, optional, backTo, tooOften, askMe, with: whom, more }: Stage): object => ({
  id, name, ...(say === '' ? {} : { say }), ...(optional ? { optional } : {}), ...(backTo === null ? {} : { backTo }), ...(tooOften === null ? {} : { tooOften }), ...(askMe ? { askMe } : {}), ...(Object.keys(whom).length === 0 ? {} : { with: whom }), ...more,
});

/** As somebody has pulled it. */
export const asWidth = (width: number): number => Math.min(WIDEST, Math.max(1, Math.round(width)));

/** The file of a workflow. Read again it says the same. */
export function asFile({ name, agentsMove, people, widths, stages, more }: Workflow): string {
  const kept = { version: VERSION, name, agentsMove, ...(people.length === 0 ? {} : { people }), ...(Object.keys(widths).length === 0 ? {} : { widths }), stages: stages.map(stageAsKept), ...more };
  return `${JSON.stringify(kept, null, 2)}\n`;
}
