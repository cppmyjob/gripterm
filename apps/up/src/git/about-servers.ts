/** Which servers the person has chosen for a branch, instead of the ones git itself would take. */
export interface Chosen {
  readonly push?: string;
  readonly pull?: string;
}

interface Said {
  readonly isThere: boolean;
  readonly at: number;
  /** Where git has seen the branch the last time, when it is not there any more; nothing when it never has. */
  readonly was: string;
}

/**
 * What is known about the servers of one repository, and git writes it down nowhere: that a
 * branch is not there, when a server has said something that changed nothing here, and which
 * server the person has chosen.
 */
export class AboutServers {
  private readonly _chosen = new Map<string, Chosen>();
  private readonly _said = new Map<string, Said>();

  /** Everything that makes a list of commits another one. */
  public get asWords(): string {
    return JSON.stringify([[...this._chosen], [...this._said].map(([name, { isThere, was }]) => [name, isThere, was])]);
  }

  public choose(branch: string, way: keyof Chosen, server: string): void {
    this._chosen.set(branch, { ...this._chosen.get(branch), [way]: server });
  }

  public chosenFor(branch: string): Chosen {
    return this._chosen.get(branch) ?? {};
  }

  /** The server has just told whether it has this branch, by the name git has for it here. */
  public hear(name: string, isThere: boolean, was = ''): void {
    this._said.set(name, { isThere, at: Date.now(), was });
  }

  /** Somebody has sent it there again, and nobody has asked where it stands. */
  public forget(name: string): void {
    this._said.delete(name);
  }

  /** The server has said that there is no such branch. Git goes on to show where it was, and when that is another place now somebody has sent it since. */
  public isMissing(name: string, now: string): boolean {
    const said = this._said.get(name);
    return said?.isThere === false && said.was === now;
  }

  public saidAt(name: string): number | null {
    return this._said.get(name)?.at ?? null;
  }
}
