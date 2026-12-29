import { type Check, count, listOf, orMissing, orNull, record, text, yesOrNo } from './shape';

/** Times are told by how long ago: two machines may disagree about the clock. */
export interface Commit {
  /** Its whole number. */
  readonly id: string;
  /** The first line of what was written about it. */
  readonly title: string;
  readonly author: string;
  readonly agoMs: number;
}

/** From the newest one on. Not all of them when there are very many. */
export interface Commits {
  readonly commits: readonly Commit[];
  readonly inAll: number;
}

/** The branch of a server that has the name of the one in the folder. What is sent goes only there, and what is fetched comes only from there. */
export interface ServerBranch {
  /** Its name, or an address when the branch is linked with one that has no name here. */
  readonly server: string;
  /** Whether it is there, by what that server has said the last time. Null when git does not write that down here: a copy may follow only some branches, and an address none. */
  readonly isThere: boolean | null;
  /** The commit it stood at then. The list goes by that one. Left out when nobody knows where what is sent arrives. */
  readonly head?: string;
  /** How long ago that was; null when nobody knows. */
  readonly saidAgoMs: number | null;
}

/** The commits of a repository, and which of them lie on a server. */
export interface History {
  /** Null when there is none in the folder, as in the middle of a rebase. */
  readonly branch: string | null;
  /** By their names. */
  readonly servers: readonly string[];
  /** Null without a server or without a branch. */
  readonly push: ServerBranch | null;
  readonly pull: ServerBranch | null;
  /** What is not in that branch of the server, or in none of its branches as long as that one is not there. Those another branch or another server has already are only counted, in `elsewhere`. Without any server these are all commits. */
  readonly unsent: Commits;
  readonly elsewhere: number;
  /** What the server has and this branch does not. */
  readonly coming: Commits;
  /** The rest, as far back as anybody reads. */
  readonly sent: readonly Commit[];
}

const commits = listOf(record<Commit>({ id: text, title: text, author: text, agoMs: count }));
const someOf = record<Commits>({ commits, inAll: count });
const serverBranch = record<ServerBranch>({ server: text, isThere: orNull(yesOrNo), head: orMissing(text), saidAgoMs: orNull(count) });

export const history: Check<History> = record<History>({
  branch: orNull(text), servers: listOf(text), push: orNull(serverBranch), pull: orNull(serverBranch), unsent: someOf, elsewhere: count, coming: someOf, sent: commits,
});
