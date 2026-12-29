import path from 'node:path';
import { type Agent, wayTo } from '@gripterm/core';
import { homeOf, wholeId } from './conversation-file';
import { lineOnScreen } from './line';
import { SAY_IT_IN_THE_TITLE, readTitle } from './title';

/** Everything Gripterm knows about Codex. Its title says all there is to say. */
export const codex: Agent = {
  kind: 'codex',
  title: 'Codex',
  command: 'codex',
  launch: async ({ conversation, env }) => await Promise.resolve().then(() => {
    let known = conversation === null ? null : wholeId(conversation.id, env);
    return {
      args: known === null ? SAY_IT_IN_THE_TITLE : ['resume', known, ...SAY_IT_IN_THE_TITLE],
      env: {},
      conversation: known,
      follow: ({ onTitle }, tell): (() => void) => {
        let hasNumber = false;
        onTitle((title) => {
          const { state, conversation: id } = readTitle(title);
          // On Windows a command shares the console with the agent, and may put its own name there. The agent never leaves its number out once it has one.
          if (id === null && hasNumber) return;
          hasNumber ||= id !== null;
          if (state !== null) tell({ kind: 'state', state });
          if (id === null || known?.startsWith(id) === true) return;
          known = id;
          tell({ kind: 'conversation', id });
        });
        // Nothing runs on its own here: when the titles stop, so does this.
        return () => undefined;
      },
    };
  }),
  line: lineOnScreen,
  isItsOwn: (file, env) => wayTo(path.join(homeOf(env), 'sessions'), file) !== null,
};
