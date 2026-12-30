import path from 'node:path';
import { type Agent, wayTo } from '@gripterm/core';
import { Called } from './called';
import { homeOf, wholeId } from './conversation-file';
import { GUARDED, door } from './door';
import { lineOnScreen } from './line';
import { saidOnScreen } from './said';
import { threads } from './threads';
import { SAY_IT_IN_THE_TITLE, readTitle } from './title';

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
      follow: ({ onTitle, ask }, tell): (() => void) => {
        let hasNumber = false;
        const called = new Called({ ask, env, conversation: known }, tell);
        onTitle((words) => {
          const title = readTitle(words);
          const { state, conversation: id } = title;
          // On Windows a command shares the console with the agent, and may put its own name there. The agent never leaves its number out once it has one.
          if (id === null && hasNumber) return;
          hasNumber ||= id !== null;
          if (state !== null) tell({ kind: 'state', state });
          if (called.look(title) && id !== null) tell({ kind: 'conversation', id });
        });
        return () => { called.stop(); };
      },
    };
  }),
  beginsWith: (words) => ['--', words],
  guarded: GUARDED,
  door,
  line: lineOnScreen,
  said: saidOnScreen,
  // With Tab it waits until the turn that is under way is over.
  sends: ['\r', '\t'],
  clears: '\u0015',
  earlier: async ({ folder, ask }, most) => await threads(ask, { folder, most }).then((all) => all?.flatMap(({ id, name, words, saidAt }) => {
    const called = name ?? words;
    return called === null ? [] : [{ id, called, isNamed: name !== null, at: saidAt }];
  }) ?? null),
  isItsOwn: (file, env) => wayTo(path.join(homeOf(env), 'sessions'), file) !== null,
};
