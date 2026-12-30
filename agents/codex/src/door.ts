import type { Agent } from '@gripterm/core';

const SERVER = 'mcp_servers.gripterm';

/** Told as settings for this run alone. The key it takes from the environment by itself. */
export const door: NonNullable<Agent['door']> = { args: ({ url, keyIn }) => ['-c', `${SERVER}.url="${url}"`, '-c', `${SERVER}.bearer_token_env_var="${keyIn}"`] };

const SETTINGS = [
  'apps', 'collab', 'config', 'daemon', 'daybreak', 'experimental', 'fast', 'ide', 'import', 'keymap', 'memories', 'model', 'personality', 'pet', 'pets', 'plugins', 'presets', 'settings', 'skills', 'statusline', 'theme', 'title', 'tui', 'vim',
];
const ACCOUNT = ['login', 'logout', 'usage'];
const RIGHTS = ['approvals', 'approve', 'cd', 'hooks', 'mcp', 'permissions', 'rc', 'remote-control', 'sandbox-add-read-dir', 'setup-default-sandbox'];
/** As its own list names them, also those that only an older or a newer version has. */
export const GUARDED: ReadonlySet<string> = new Set([...SETTINGS, ...ACCOUNT, ...RIGHTS]);
