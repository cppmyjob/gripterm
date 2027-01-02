import path from 'node:path';
import { type Agent, wayTo } from '@gripterm/core';
import { Called } from './called';
import { bornAt, homeOf, wholeId } from './conversation-file';
import { GUARDED, door } from './door';
import { UNKNOWN, holds, lineOnScreen, sentOnScreen } from './line';
import { models } from './models';
import { saidOnScreen } from './said';
import { threads } from './threads';
import { SAY_IT_IN_THE_TITLE, readTitle } from './title';

/** A new conversation begins with a word of the person, or with the start, and they may have typed on before its number is there. One that was begun so long before that is an older one, and they have gone back to it. */
const OLDER_BY_MS = 5000;
/** A line of Gripterm itself has hardly more than twice as many. */
const SIGNS_AT_ONCE = 100;

/** Everything Gripterm knows about Codex. Its title says all there is to say. */
export const codex: Agent = {
  kind: 'codex',
  title: 'Codex',
  mark: { letters: 'Cx', ground: '#2c5a55', ink: '#c4ece4' },
  command: 'codex',
  launch: async ({ conversation, env }) => await Promise.resolve().then(() => {
    const known = conversation === null ? null : wholeId(conversation.id, env);
    return {
      args: known === null ? SAY_IT_IN_THE_TITLE : ['resume', known, ...SAY_IT_IN_THE_TITLE],
      env: {},
      conversation: known,
      follow: ({ onTitle, onTyped, ask }, tell): (() => void) => {
        let hasNumber = false;
        let typedAt = Date.now();
        onTyped(() => { typedAt = Date.now(); });
        const called = new Called({ ask, env, conversation: known }, tell);
        onTitle((words) => {
          const title = readTitle(words);
          const { state, conversation: id } = title;
          // On Windows a command shares the console with the agent, and may put its own name there. The agent never leaves its number out once it has one.
          if (id === null && hasNumber) return;
          hasNumber ||= id !== null;
          if (state !== null) tell({ kind: 'state', state });
          if (called.look(title) && id !== null) tell({ kind: 'conversation', id, ...((bornAt(id) ?? Infinity) < typedAt - OLDER_BY_MS ? { isOld: true } : {}) });
        });
        return () => { called.stop(); };
      },
    };
  }),
  models,
  hasConversation: (id, env) => wholeId(id, env) !== null,
  beginsWith: (words) => ['--', words],
  guarded: GUARDED,
  door,
  line: lineOnScreen,
  sent: sentOnScreen,
  holds,
  unknown: UNKNOWN,
  said: saidOnScreen,
  // With Tab it waits until the turn that is under way is over.
  sends: ['\r', '\t'],
  // Ctrl with U does nothing in some versions. So that many signs are taken away one by one.
  clears: '\u007F'.repeat(SIGNS_AT_ONCE),
  earlier: async ({ folder, ask }, most) => await threads(ask, { folder, most }).then((all) => all?.flatMap(({ id, name, words, saidAt }) => {
    const called = name ?? words;
    return called === null ? [] : [{ id, called, isNamed: name !== null, at: saidAt }];
  }) ?? null),
  isItsOwn: (file, env) => wayTo(path.join(homeOf(env), 'sessions'), file) !== null,
};
