import path from 'node:path';
import { type Agent, type Ask, type EnvChange, type LaunchPlan, wayTo } from '@gripterm/core';
import { hasSet } from './chosen';
import { fileOf } from './conversation-file';
import { followWith } from './follow';
import { GUARDED, door } from './door';
import { homeOf } from './home';
import { holds, lineOnScreen } from './line';
import { saidOnScreen, sentOnScreen, unknownOnScreen } from './said';
import { LISTING, WITH_THE_VIEW, readListing } from './listing';
import { models } from './models';
import { hearsOthers } from './others';
import { ownList } from './own-list';
import { drawsFor } from './paper';
import { plansFolder } from './plans-folder';

/** What a running Claude Code tells the programs it starts about itself. A terminal of ours is not one of them. */
const NAMES_OF_ANOTHER_RUN = [
  'CLAUDECODE', 'CLAUDE_CODE_BRIDGE_SESSION_ID', 'CLAUDE_CODE_CHILD_NOTES_DIR', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_CODE_MESSAGING_SOCKET', 'CLAUDE_CODE_MESSAGING_TOKEN',
  'CLAUDE_CODE_SESSION_ATTENDED', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_SSE_PORT', 'CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS', 'CLAUDE_ENV_FILE', 'CLAUDE_PID', 'CLAUDE_PROJECT_DIR',
];

const ENV: EnvChange = {
  ...Object.fromEntries(NAMES_OF_ANOTHER_RUN.map((name) => [name, null])),
  // One key would send the conversation to the background: out of this window, and alive after it is closed.
  CLAUDE_CODE_DISABLE_AGENT_VIEW: '1',
};

/**
 * With this it prints the whole address behind every file it names. Without it a long
 * path is cut in the middle, and nobody knows which file that was. Somebody who has
 * chosen a value of their own keeps it.
 */
const LINKS = 'FORCE_HYPERLINK';

/** One that was closed a moment ago is still in the listing while it puts its things away, for up to five seconds. */
const GOODBYE = { afterMs: 1000, looks: 6 };

async function isOpenSomewhere(id: string, ask: Ask): Promise<boolean> {
  for (let look = 1; ; look += 1) {
    const running = readListing(await ask(LISTING, WITH_THE_VIEW)) ?? [];
    if (!running.some(({ sessionId }) => sessionId === id)) return false;
    if (look === GOODBYE.looks) return true;
    await new Promise((resolve) => { setTimeout(resolve, GOODBYE.afterMs); });
  }
}

/** The name goes into the conversation itself. So only one that the person has written, and only while the conversation is not called so yet. */
const nameFor = (name: LaunchPlan['name'], isNew: boolean): readonly string[] => (name !== null && (isNew || !name.isKnown) ? [`--name=${name.words}`] : []);

/** What it has noted down for the next time. It lies beside the conversations of a project, and is there to be read. */
const NOTES = 'memory';

/** One word like `update` is a command of the program itself, also behind `--`. With a space behind it it is what somebody wants to say. */
const A_COMMAND = /^[a-z][a-z-]*$/iu;

/** Everything Gripterm knows about Claude Code. How it asks for permission is the person's own setting. */
export const claudeCode: Agent = {
  kind: 'claude-code',
  title: 'Claude Code',
  mark: { letters: 'CC', ground: '#4a4468', ink: '#dcd4f7' },
  command: 'claude',
  launch: async ({ name, folder, conversation, freshId, env, ask, paper }) => {
    const goOnWith = conversation !== null && fileOf(conversation.id, env) !== null ? conversation.id : null;
    if (goOnWith !== null && await isOpenSomewhere(goOnWith, ask)) return { refused: 'This conversation is open in another terminal. Close it there first.' };
    const named = nameFor(name, goOnWith === null);
    const [drawn, { env: forOthers, ...others }] = await Promise.all([drawsFor({ paper, env, folder }), hearsOthers({ env, folder })]);
    return {
      args: [...(goOnWith === null ? ['--session-id', freshId] : ['--resume', goOnWith]), ...named, ...drawn.args],
      env: { ...ENV, ...(hasSet(LINKS, env) ? {} : { [LINKS]: '1' }), ...drawn.env, ...forOthers },
      conversation: goOnWith ?? freshId,
      ...others,
      follow: followWith({ env, folder, conversation: goOnWith ?? freshId, isNamed: named.length > 0 }),
    };
  },
  models,
  beginsWith: (words) => ['--', A_COMMAND.test(words) ? `${words} ` : words],
  guarded: GUARDED,
  door,
  line: lineOnScreen,
  said: saidOnScreen,
  refuses: unknownOnScreen,
  sent: sentOnScreen,
  holds,
  sends: ['\r'],
  clears: '\u0015',
  earlier: async ({ folder, env }, most) => await ownList(folder, env, most),
  hasConversation: (id, env) => fileOf(id, env) !== null,
  papers: plansFolder,
  isItsOwn: (file, env) => {
    const [, place = NOTES] = wayTo(path.join(homeOf(env), 'projects'), file)?.split('/') ?? [];
    return place !== NOTES;
  },
  copies: '.claude/worktrees',
};
