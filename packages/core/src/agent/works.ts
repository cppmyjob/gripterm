/** A model by all the names it has. */
export interface ModelName {
  /** What the program of the agent takes for it at the start. */
  readonly id: string;
  /** How that program writes it down with every turn. */
  readonly full: string;
  /** What a person reads. */
  readonly title: string;
}

/** A model that an agent offers. */
export interface Model extends ModelName {
  /** How much it can think before it answers, by the words of its agent. None when nobody can choose that. */
  readonly efforts: readonly string[];
}

/** With which model an agent works and how much that thinks. What is null here its program takes by itself, as the person has set it there. */
export interface Works {
  readonly model: ModelName | null;
  readonly effort: string | null;
}

/** The same as an agent has written it down, or as somebody has named it. */
export interface Worked {
  readonly model: string | null;
  readonly effort: string | null;
}

/** What was chosen for a terminal. */
export interface Chosen extends Works {
  /** When that was. What its agent has worked with since counts for more: the person may have changed it there. */
  readonly at: number;
  /** The conversation before the one that is open now, when the agent has worked in it. Left out when there is none. */
  readonly before?: string;
}

/** It goes into a command line, and a foreign text may have a hand in it. */
const A_MODEL = /^[a-z\d][\w.:/@[\]-]{0,99}$/iu;
const AN_EFFORT = /^[a-z][\w-]{0,29}$/iu;
const like = (sign: RegExp, name: string | null): string | null => (name !== null && sign.test(name) ? name : null);

/** Without what nobody could give to a program. */
export const asWorked = ({ model, effort }: Worked): Worked => ({ model: like(A_MODEL, model), effort: like(AN_EFFORT, effort) });
export const canBeTold = ({ model, effort }: Works): boolean => (model === null || like(A_MODEL, model.id) !== null) && (effort === null || like(AN_EFFORT, effort) !== null);

const same = (one: string, other: string): boolean => one.toLowerCase() === other.trim().toLowerCase();

/** The one somebody means by this name: the short one, the long one, or the one on the screen. */
export const modelCalled = (models: readonly Model[], name: string): Model | undefined => models.find(({ id }) => same(id, name)) ?? models.find(({ full }) => same(full, name)) ?? models.find(({ title }) => same(title, name));

/** What can be chosen together with this model. Nobody knows which one is the usual one of the person, so without a model, or with a strange one, it is what all of them have. */
export function effortsWith(models: readonly Model[], model: string | null): readonly string[] {
  const chosen = model === null ? undefined : modelCalled(models, model);
  const [first, ...others] = chosen === undefined ? models : [chosen];
  return first?.efforts.filter((effort) => others.every(({ efforts }) => efforts.includes(effort))) ?? [];
}

/** By all its names, when it is one of these. Of another one there is only that name. */
function named(models: readonly Model[], name: string): ModelName {
  const { id, full, title } = modelCalled(models, name) ?? { id: name, full: name, title: name };
  return { id, full, title };
}

/** The first time there was no list, and only what its agent writes down. */
const nowNamed = (models: readonly Model[], model: ModelName): ModelName => (model.title === model.full ? named(models, model.full) : model);

/** What an agent works with, for another one that is to work with the same. */
export const asWorks = (worked: Worked, models: readonly Model[]): Works => {
  const { model, effort } = asWorked(worked);
  return { model: model === null ? null : named(models, model), effort };
};

/** What was chosen, as it has become since. Nobody has chosen what is null, so it stays so. */
export function goneOnWith({ model, effort }: Works, last: Worked, models: readonly Model[]): Works {
  const now = asWorks(last, models);
  const next = model !== null && now.model !== null && now.model.full !== model.full ? now.model : model;
  return { model: next === null ? null : nowNamed(models, next), effort: effort === null ? null : now.effort ?? effort };
}

/** For a person, and for an agent that has to know. Nothing when nothing was chosen. */
export const worksInWords = ({ model, effort }: Works): string => [model?.title ?? null, effort].filter((part) => part !== null).join(', ');

/** The effort of that name, for the model it is to go with; or why there is none. */
function chosenEffort(models: readonly Model[], effort: string, model: ModelName | null): { readonly effort: string } | { readonly refused: string } {
  const efforts = effortsWith(models, model?.id ?? null);
  const level = efforts.find((one) => same(one, effort));
  if (level !== undefined) return { effort: level };
  const whose = model === null ? 'for its usual model' : `for ${model.title}`;
  return { refused: efforts.length === 0 ? `Nobody can choose an effort ${whose}.` : `There is no effort "${effort}" ${whose}. There are: ${efforts.join(', ')}.` };
}

/**
 * What an agent has named, by what there is; or why that cannot be. `own` is the model the
 * new one works with when none is named.
 */
export function choose(models: readonly Model[], { model, effort }: Worked, own: ModelName | null): Works | { readonly refused: string } {
  const found = model === null ? undefined : modelCalled(models, model);
  if (model !== null && found === undefined) return { refused: `There is no model "${model}". There are: ${models.map(({ id }) => id).join(', ')}.` };
  const works = found === undefined ? own : named(models, found.id);
  if (effort === null) return { model: works, effort: null };
  const level = chosenEffort(models, effort, works);
  return 'refused' in level ? level : { model: works, ...level };
}
