import type { Agent, EnvChange } from '@gripterm/core';
import { hasSomethingToGoOnWith } from './conversation-file';
import { follow } from './follow';
import { LISTING, WITH_THE_VIEW, readListing } from './listing';

/** What a running Claude Code tells the programs it starts about itself. A terminal of ours is not one of them. */
const NAMES_OF_ANOTHER_RUN = [
  'CLAUDECODE', 'CLAUDE_CODE_BRIDGE_SESSION_ID', 'CLAUDE_CODE_CHILD_SESSION', 'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_EXECPATH', 'CLAUDE_CODE_MESSAGING_SOCKET',
  'CLAUDE_CODE_MESSAGING_TOKEN', 'CLAUDE_CODE_SESSION_ID', 'CLAUDE_CODE_SSE_PORT', 'CLAUDE_ENV_FILE', 'CLAUDE_PID', 'CLAUDE_PROJECT_DIR',
];

const ENV: EnvChange = {
  ...Object.fromEntries(NAMES_OF_ANOTHER_RUN.map((name) => [name, null])),
  // One key would send the conversation to the background: out of this window, and alive after it is closed.
  CLAUDE_CODE_DISABLE_AGENT_VIEW: '1',
};

/** Everything Gripterm knows about Claude Code. How it asks for permission is the person's own setting. */
export const claudeCode: Agent = {
  kind: 'claude-code',
  title: 'Claude Code',
  command: 'claude',
  launch: async ({ name, conversation, freshId, env, ask }) => {
    const goOnWith = conversation !== null && hasSomethingToGoOnWith(conversation.id, env) ? conversation.id : null;
    if (goOnWith !== null) {
      const running = readListing(await ask(LISTING, WITH_THE_VIEW)) ?? [];
      if (running.some(({ sessionId }) => sessionId === goOnWith)) return { refused: 'This conversation is open in another terminal. Close it there first.' };
    }
    return {
      args: [...(goOnWith === null ? ['--session-id', freshId] : ['--resume', goOnWith]), `--name=${name}`],
      env: ENV,
      conversation: goOnWith ?? freshId,
      follow,
    };
  },
};
