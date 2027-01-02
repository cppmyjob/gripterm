import type { Agent } from '@gripterm/core';

const SERVER = 'gripterm';
/** Where an administrator lets nobody name a server for one run, it ends with these words. The edge of the terminal may break them anywhere. */
const FORBIDDEN = /disableSideloadFlags|cannotdynamicallyconfigureMCPservers/u;

/** Told by its command line, so it holds for this run alone and changes no settings. */
export const door: NonNullable<Agent['door']> = {
  args: ({ url, keyIn, addition = null }) => [
    // Its tools are there from the beginning, and not to be searched for. They are not the same in every terminal, so nothing of them is kept for the next one.
    `--mcp-config=${JSON.stringify({ mcpServers: { [SERVER]: { type: 'http', url, headers: { Authorization: `Bearer \${${keyIn}}` }, alwaysLoad: true, discoveryCache: false } } })}`,
    // These are harmless, and it would ask for them too. A rule of the person counts for more.
    `--allowedTools=${['answer', 'send_message', 'read_messages', 'close_terminal', 'move_to_stage'].map((tool) => `mcp__${SERVER}__${tool}`).join(',')}`,
    ...(addition === null ? [] : [`--plugin-dir=${addition}`]),
  ],
  isForbidden: ({ rows }) => FORBIDDEN.test(rows.join('').replaceAll(/\s/gu, '')),
};

const SETTINGS = [
  'advisor', 'auto-mode-setup', 'autocompact', 'checkup', 'chrome', 'config', 'doctor', 'effort', 'fast', 'focus', 'ide', 'import', 'keybindings', 'memory', 'model', 'output-style', 'privacy-settings', 'project',
  'remote-env', 'scroll-speed', 'settings', 'setup-bedrock', 'setup-vertex', 'skills', 'statusline', 'tags', 'terminal-setup', 'theme', 'tui', 'update-config', 'vim', 'voice',
];
const ACCOUNT = ['login', 'logout', 'passes', 'rate-limit-options', 'upgrade', 'usage-credits', 'web-setup'];
const RIGHTS = [
  'add-dir', 'agents', 'allowed-tools', 'cd', 'claude-approvals', 'fewer-permission-prompts', 'hooks', 'install-github-app', 'install-slack-app', 'marketplace', 'mcp', 'permissions', 'plugin', 'plugins', 'rc',
  'reload-plugins', 'remote-control', 'sandbox',
];
/** As its own reference names them, with every other name they have. */
export const GUARDED: ReadonlySet<string> = new Set([...SETTINGS, ...ACCOUNT, ...RIGHTS]);
