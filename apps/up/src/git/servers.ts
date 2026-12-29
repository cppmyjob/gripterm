import type { Chosen } from './about-servers';

const OF_A_SERVER = /^remote\.(.+)\.url$/su;
/** Git takes it when nobody has said which one, and every copy has one of that name. */
const THE_USUAL_ONE = 'origin';

/** The settings of git by their names, as `git config --null --get-regexp` prints them. Some have several values. */
export function settingsIn(printed: string): ReadonlyMap<string, readonly string[]> {
  const all = printed.split('\0').map((one) => { const [name = '', ...value] = one.split('\n'); return { name, value: value.join('\n') }; });
  return new Map([...Map.groupBy(all, ({ name }) => name)].map(([name, values]) => [name, values.map(({ value }) => value)]));
}

/** A name has neither of them. */
const IN_AN_ADDRESS = /[\\/:]/u;

export interface Servers {
  /** Every one the repository knows, by its name. */
  readonly all: readonly string[];
  /** Where git itself would send this branch to, and where it would fetch it from: a name, or an address when it is linked with one. */
  readonly push: string | null;
  readonly pull: string | null;
}

/** Git writes down where this branch is on that server whenever it hears of it, by the usual name. A copy that was made with only one branch does that for no other, and a person may have chosen other names. */
export function follows(server: string, branch: string, settings: ReadonlyMap<string, readonly string[]>): boolean {
  return (settings.get(`remote.${server}.fetch`) ?? []).some((line) => {
    const [from = '', to = ''] = line.replace(/^\+/u, '').split(':');
    const isOne = !from.endsWith('*');
    const [begins, name] = [from.replace(/\*$/u, ''), `refs/heads/${branch}`];
    return (isOne ? name === from : name.startsWith(begins)) && `${to.replace(/\*$/u, '')}${isOne ? '' : name.slice(begins.length)}` === `refs/remotes/${server}/${branch}`;
  });
}

/** Some work with two: they fetch from the one everybody shares, and send to one of their own. What the person has chosen here goes before all that git knows. */
export function serversFor(branch: string, settings: ReadonlyMap<string, readonly string[]>, chosen: Chosen = {}): Servers {
  const all = [...settings.keys()].flatMap((name) => OF_A_SERVER.exec(name)?.[1] ?? []);
  const usual = all.includes(THE_USUAL_ONE) ? THE_USUAL_ONE : all[0] ?? null;
  // A branch may be linked with another one of the same folder, which is a dot, and with a server that is gone.
  const first = (...names: readonly string[]): string | null => names.map((name) => settings.get(name)?.at(-1) ?? '').find((server) => all.includes(server) || IN_AN_ADDRESS.test(server)) ?? usual;
  const linked = `branch.${branch}.remote`;
  const [push, pull] = [chosen.push, chosen.pull].map((server) => (server !== undefined && all.includes(server) ? server : null));
  return { all, push: push ?? first(`branch.${branch}.pushremote`, 'remote.pushdefault', linked), pull: pull ?? first(linked) };
}
