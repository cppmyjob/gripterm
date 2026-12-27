import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Put together from pieces, so that nothing here looks like a key somebody lost. */
const KEY = ['sk', 'ant', 'api03', 'made-up-for-tests-and-not-a-real-key-at-all', '0000000000000000000'].join('-');
/** The program remembers an approved key by its last characters. */
const REMEMBERED = 20;

/** Names that belong to the person, or to another run this one was started from. */
const OF_THE_PERSON = /^(?:CLAUDE|ANTHROPIC|OPENAI|CODEX|AI_AGENT|GIT_)/iu;

/** The environment of this process without anything that names an agent, an account or a run. */
function cleanEnvironment(): Record<string, string> {
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined && !OF_THE_PERSON.test(entry[0])));
}

export interface ClaudeProfile {
  /** An empty folder that becomes the whole memory of the program. */
  readonly home: string;
  readonly model: string;
  readonly trusted: readonly string[];
  /** Settings a person could have written in their own profile. */
  readonly settings?: Readonly<Record<string, unknown>>;
}

/** Everything the real Claude Code needs to run in a test and touch nothing of the person's. */
export function claudeEnvironment({ home, model, trusted, settings = {} }: ClaudeProfile): Record<string, string> {
  mkdirSync(home, { recursive: true });
  writeFileSync(path.join(home, '.claude.json'), JSON.stringify({
    hasCompletedOnboarding: true,
    theme: 'dark',
    // Otherwise it begins with a question: shall it decide about permissions by itself from now on?
    hasSeenAutoDefaultNudge: true,
    customApiKeyResponses: { approved: [KEY.slice(-REMEMBERED)], rejected: [] },
    projects: Object.fromEntries(trusted.map((folder) => [folder.replaceAll('\\', '/'), { hasTrustDialogAccepted: true, hasCompletedProjectOnboarding: true }])),
  }));
  writeFileSync(path.join(home, 'settings.json'), JSON.stringify(settings));
  return { ...cleanEnvironment(), CLAUDE_CONFIG_DIR: home, ANTHROPIC_BASE_URL: model, ANTHROPIC_API_KEY: KEY, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1' };
}
