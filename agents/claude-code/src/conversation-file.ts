import { globSync } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { homeOf } from './home';

type Env = Readonly<Record<string, string | undefined>>;

const AN_ID = /^[\da-f-]{8,}$/iu;
const CONVERSATION = /^[\da-f-]{8,}\.jsonl$/iu;
/** The copies it makes of a repository to work in have projects of their own. */
const COPIES = '--claude-worktrees-';
/** A longer path is cut in the name of its project. */
const SURE_SIGNS = 100;

/** Where a conversation is written down; null when nothing was said in it yet. It may move to the folder of another project with the person. */
export function fileOf(id: string, env: Env): string | null {
  if (!AN_ID.test(id)) return null;
  const [file] = globSync(`projects/*/${id}.jsonl`, { cwd: homeOf(env) });
  return file === undefined ? null : path.join(homeOf(env), file);
}

/** Several folders may have one name for their project. */
const projectOf = (folder: string): string => folder.replaceAll(/[^a-z\d]/giu, '-').toLowerCase();

function isProjectOf(folder: string, project: string): boolean {
  const [name, wanted] = [project.toLowerCase(), projectOf(folder)];
  return wanted.length > SURE_SIGNS ? name.startsWith(wanted.slice(0, SURE_SIGNS)) : name === wanted;
}

/** What was said in this folder may lie there: in its own project, or in that of a copy of its repository. */
function mayHold(project: string, folder: string): boolean {
  const [repository = '', copy] = project.toLowerCase().split(COPIES);
  return isProjectOf(folder, project) || (copy !== undefined && `${projectOf(folder)}-`.startsWith(`${repository}-`));
}

export const isInProjectOf = (folder: string, file: string): boolean => isProjectOf(folder, path.basename(path.dirname(file)));

const namesIn = async (folder: string): Promise<readonly string[]> => await readdir(folder).catch(() => []);

interface Written {
  readonly file: string;
  /** When something was written there the last time. */
  readonly at: number;
}

/** The files in which conversations of this folder may be, the last one first. */
export async function filesAbout(folder: string, env: Env): Promise<readonly Written[]> {
  const home = path.join(homeOf(env), 'projects');
  const projects = (await namesIn(home)).filter((name) => mayHold(name, folder)).map((name) => path.join(home, name));
  const names = await Promise.all(projects.map(async (project) => (await namesIn(project)).filter((name) => CONVERSATION.test(name)).map((name) => path.join(project, name))));
  const found = await Promise.all(names.flat().map(async (file) => await stat(file).then((about) => ({ file, at: Math.round(about.mtimeMs) }), () => null)));
  return found.filter((one) => one !== null).sort((one, other) => other.at - one.at);
}
