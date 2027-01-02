import { describe, expect, it } from 'vitest';
import { claudeCode } from './claude-code';

describe('the door of Gripterm', () => {
  const at = { url: 'http://127.0.0.1:7/agents', keyIn: 'THE_KEY' };
  const args = claudeCode.door?.args(at) ?? [];

  it('is one more server for this run only. Its key is read from the environment: a command line anybody here can read', () => {
    const [server = '', ...others] = args;
    expect(server).toMatch(/^--mcp-config=\{/u);
    expect(JSON.parse(server.slice('--mcp-config='.length))).toStrictEqual({ mcpServers: { gripterm: { type: 'http', url: 'http://127.0.0.1:7/agents', headers: { Authorization: 'Bearer ${THE_KEY}' }, alwaysLoad: true, discoveryCache: false } } });
    expect(others).toStrictEqual(['--allowedTools=mcp__gripterm__answer,mcp__gripterm__send_message,mcp__gripterm__read_messages,mcp__gripterm__close_terminal,mcp__gripterm__move_to_stage']);
  });

  it('lets its program bring what other agents have written, with an addition for this run only', () => {
    expect(claudeCode.door?.args({ ...at, addition: '/data/mods/one' })).toStrictEqual([...args, '--plugin-dir=/data/mods/one']);
  });

  it('may be forbidden by an administrator, and the program says so before it ends, in two ways', () => {
    const isForbidden = (...rows: readonly string[]): boolean | undefined => claudeCode.door?.isForbidden?.({ rows, written: rows, cursor: null });
    expect([
      isForbidden('Ask your administrator to remove disableSideload', 'Flags from managed settings, or use an approved marketplace'),
      isForbidden('You cannot dynamically configure MCP servers when an enterprise MCP', 'config is present'), isForbidden('Error: Session ID is already in use.'), isForbidden(),
    ]).toStrictEqual([true, true, false, false]);
  });
});

describe('what no other agent may set it to', () => {
  const guards = (command: string): boolean => claudeCode.guarded?.has(command) ?? false;

  it('are the commands that change settings, the account or rights, under all their names, and not those that begin some work', () => {
    expect(['model', 'config', 'settings', 'effort', 'output-style', 'memory', 'login', 'logout', 'upgrade', 'permissions', 'allowed-tools', 'add-dir', 'mcp', 'plugin', 'hooks', 'sandbox', 'remote-control', 'rc'].filter((one) => !guards(one))).toStrictEqual([]);
    expect(['init', 'plan', 'code-review', 'review', 'security-review', 'loop', 'goal', 'run'].filter(guards)).toStrictEqual([]);
  });
});
