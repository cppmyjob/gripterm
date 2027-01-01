import { type Located, type Wrong, readJson } from './json';
import { type Described, type Found, stagesInText, titleOf } from './read-text';
import { LONGEST_LINE, LONGEST_NAME, MOST_PEOPLE, MOST_STAGES, type Workflow, isSameName, oneLine, workflowIn } from './workflow';

/** Something in the text that is not on the board, and why. */
export interface Left {
  readonly words: string;
  readonly why: string;
  readonly line: number;
}

/** What somebody has written or opened, read as a workflow. */
export interface ReadWorkflow {
  /** How the stages were recognised, for the person who reads it. */
  readonly by: Found['by'] | 'JSON';
  readonly workflow: Workflow;
  /** From which line each stage is. */
  readonly lines: readonly number[];
  readonly left: readonly Left[];
}

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> => typeof value === 'object' && value !== null && !Array.isArray(value);
/** The first of these fields that says something. */
const pick = (thing: Readonly<Record<string, unknown>>, ...names: readonly string[]): unknown => names.map((name) => thing[name]).find((value) => value !== undefined && value !== null);
const asText = (value: unknown): string => (typeof value === 'string' || typeof value === 'number' ? String(value) : '');

/** "PM, QA", ["PM", "QA"] or { "PM": "answers questions" }. */
function asWith(given: unknown): Readonly<Record<string, string>> {
  if (isRecord(given)) return Object.fromEntries(Object.entries(given).map(([who, does]) => [who, asText(does)]));
  const all = Array.isArray(given) ? given.map(asText) : asText(given).split(',');
  return Object.fromEntries(all.map((who) => who.trim()).filter((who) => who !== '').map((who) => [who, '']));
}

/** A stage as another board writes it. What it says besides stays out: nobody here would know what it means. */
function stageOfAnother(given: unknown): unknown {
  if (!isRecord(given)) return given;
  const { id, tooOften, askMe } = given;
  return { ...(typeof id === 'string' ? { id } : {}), name: asText(pick(given, 'name', 'title', 'id')), say: asText(pick(given, 'say', 'prompt', 'command')), optional: pick(given, 'optional', 'skip') === true, backTo: pick(given, 'backTo', 'back'), ...(tooOften === undefined ? {} : { tooOften }), ...(askMe === undefined ? {} : { askMe }) };
}

const nameOfStage = (given: unknown): string => (isRecord(given) ? asText(pick(given, 'name', 'title', 'id')) : asText(given));

/** The first with each name, as many as there may be. Nobody could tell two with one name apart. */
function withoutTwins<One>(all: readonly One[], nameOf: (one: One) => string, line: (one: One) => number): { readonly taken: readonly One[]; readonly left: readonly Left[] } {
  const taken: One[] = [];
  const left: Left[] = [];
  for (const one of all) {
    const words = nameOf(one);
    const why = taken.some((other) => isSameName(nameOf(other), words)) ? 'There is a stage with this name already.' : taken.length === MOST_STAGES ? `There are at most ${MOST_STAGES} stages.` : null;
    if (words.trim() === '') continue;
    if (why === null) taken.push(one);
    else left.push({ words, why, line: line(one) });
  }
  return { taken, left };
}

/** Whoever takes part at a stage, and the line that says so. */
interface With {
  readonly with: Readonly<Record<string, string>>;
  readonly line: number;
}

/** Why nobody can take part under this name; null when they can. */
function whyNobody(who: string, known: readonly string[]): string | null {
  const read = oneLine(who, 'The name of somebody who takes part', LONGEST_NAME);
  if ('refused' in read) return read.refused;
  return known.length === MOST_PEOPLE ? `At most ${MOST_PEOPLE} people take part.` : null;
}

/** Those who are named by themselves come first, then the others as they turn up, each once however it is written. Who is too much is left out everywhere. */
function everybody(people: readonly string[], stages: readonly With[]): { readonly people: readonly string[]; readonly left: readonly Left[] } {
  const known: string[] = [];
  const left: Left[] = [];
  for (const { who, line } of [{ with: Object.fromEntries(people.map((one) => [one, ''])), line: 1 }, ...stages].flatMap((stage) => Object.keys(stage.with).map((one) => ({ who: one, line: stage.line })))) {
    if (known.some((one) => isSameName(one, who)) || left.some(({ words }) => isSameName(words, who))) continue;
    const why = whyNobody(who, known);
    if (why === null) known.push(who);
    else left.push({ words: who, why, line });
  }
  return { people: known, left };
}

/** Each of them once, as they are called, with the first thing they do there. */
function withThose(all: Readonly<Record<string, string>>, people: readonly string[]): Readonly<Record<string, string>> {
  return Object.fromEntries(people.flatMap((who) => { const does = Object.entries(all).filter(([one]) => isSameName(one, who)).map(([, words]) => words); return does.length === 0 ? [] : [[who, does.find((words) => words !== '') ?? '']]; }));
}

/** Those who take part, as far as the text names them by themselves. */
const namesIn = (people: unknown): readonly string[] => (Array.isArray(people) ? people.map((who) => asText(who).trim()).filter((who) => who !== '') : []);
/** Only what says something. */
const withoutNothing = (thing: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> => Object.fromEntries(Object.entries(thing).filter(([, value]) => value !== undefined && value !== ''));

/** The stages that stand there, whatever their list is called; null when there is none. */
function listIn(read: Located): readonly Located[] | null {
  const list = isRecord(read.value) ? ['stages', 'steps', 'phases', 'columns'].map((name) => read.inside.get(name)).find((one) => (one?.value ?? null) !== null) : read;
  return Array.isArray(list?.value) ? [...list.inside.values()] : null;
}
const lineOf = ({ line }: { readonly line: number }): number => line;

/** The file of another board, written as we write ours. */
function asOurs({ value }: Located, list: readonly Located[]): { readonly text: string; readonly lines: readonly number[]; readonly left: readonly Left[] } {
  const all = isRecord(value) ? value : {};
  const { taken, left } = withoutTwins(list, (one) => nameOfStage(one.value), lineOf);
  const stages = taken.map(({ value: one, line }) => ({ stage: stageOfAnother(one), with: isRecord(one) ? asWith(one.with) : {}, line }));
  const { people, left: others } = everybody(namesIn(all.people), stages);
  return { text: JSON.stringify({ ...withoutNothing({ version: all.version, name: asText(all.name), agentsMove: all.agentsMove, widths: all.widths }), people, stages: stages.map(({ stage, with: whom }) => (isRecord(stage) ? { ...stage, with: withThose(whom, people) } : stage)) }), lines: taken.map(lineOf), left: [...left, ...others] };
}

function fromJson(read: Located, text: string, called: string): ReadWorkflow | { readonly wrong: Wrong } {
  const list = listIn(read);
  if (list === null) return { wrong: { why: 'This is JSON, but there is no list of stages in it.', line: null } };
  const own = workflowIn(text, called);
  if ('workflow' in own) return { by: 'JSON', workflow: own.workflow, lines: list.map(lineOf), left: [] };
  const other = asOurs(read, list);
  const again = workflowIn(other.text, called);
  // What is wrong with it is said with its line, and only the text as it was written has one.
  return 'wrong' in again ? { wrong: own.wrong } : { by: 'JSON', workflow: again.workflow, lines: other.lines, left: other.left };
}

const shortened = (name: string): string => (name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME - 1).trimEnd()}\u2026` : name);

function fromText(text: string, called: string): ReadWorkflow | { readonly wrong: Wrong } {
  const found = stagesInText(text);
  if (found === null) return { wrong: { why: 'No stages found here. A stage is a line of its own, a part of a list, or a heading with a number.', line: null } };
  const { taken, left } = withoutTwins<Described>(found.stages.map((one) => ({ ...one, name: shortened(one.name) })), ({ name }) => name, lineOf);
  const tooLong = taken.filter(({ say }) => say.length > LONGEST_LINE).map(({ say, line }) => ({ words: say, why: `An agent is told at most ${LONGEST_LINE} signs.`, line }));
  const noStages = found.others.map(({ name, line, partOf }) => ({ words: shortened(name), why: partOf === null ? 'It is in another list.' : `It is a part of \u201C${shortened(partOf)}\u201D.`, line }));
  const { people, left: others } = everybody([], taken);
  const stages = taken.map(({ name, say, optional, with: whom }) => ({ name, say: say.length > LONGEST_LINE ? '' : say, optional, with: withThose(whom, people) }));
  const read = workflowIn(JSON.stringify({ name: shortened(titleOf(text) || called), people, stages }), called);
  return 'wrong' in read ? { wrong: { ...read.wrong, line: null } } : { by: found.by, workflow: read.workflow, lines: taken.map(({ line }) => line), left: [...left, ...tooLong, ...others, ...noStages] };
}

/** A picture, a link or a box to tick begins with a bracket too. */
const LOOKS_LIKE_JSON = /^\s*(?:\{|\[\s*["{])/u;

/** Reads a text of any kind as a workflow, or says why nobody can. It is called as its file when it says nothing of a name. */
export function readWorkflow(given: string, called: string): ReadWorkflow | { readonly wrong: Wrong } {
  const text = given.replace(/^\uFEFF/u, '');
  if (!LOOKS_LIKE_JSON.test(text)) return fromText(text, called);
  const read = readJson(text);
  return 'wrong' in read ? read : fromJson(read, text, called);
}
