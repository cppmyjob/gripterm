import { expect, it } from 'vitest';
import { codex } from './codex';

it('finds the door of Gripterm by a setting for this run only, and its key in the environment', () => {
  expect(codex.door?.args({ url: 'http://127.0.0.1:7/agents', keyIn: 'THE_KEY' })).toStrictEqual(['-c', 'mcp_servers.gripterm.url="http://127.0.0.1:7/agents"', '-c', 'mcp_servers.gripterm.bearer_token_env_var="THE_KEY"']);
});

it('no other agent may set it to a command that changes settings, the account or rights. Those that begin some work are free', () => {
  const guards = (command: string): boolean => codex.guarded?.has(command) ?? false;
  expect(['model', 'permissions', 'approvals', 'logout', 'mcp', 'plugins', 'hooks', 'config', 'memories', 'cd'].filter((one) => !guards(one))).toStrictEqual([]);
  expect(['init', 'review', 'plan', 'goal', 'compact'].filter(guards)).toStrictEqual([]);
});
