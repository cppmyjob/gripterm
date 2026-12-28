import { homedir } from 'node:os';
import path from 'node:path';

/** Where it keeps its settings, its conversations and its plans. */
export const homeOf = (env: Readonly<Record<string, string | undefined>>): string => env.CLAUDE_CONFIG_DIR ?? path.join(homedir(), '.claude');
