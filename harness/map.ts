/**
 * The map of the repository: which parts exist and which may use which.
 *
 * The linter, the tests and the commit check all read this one file, so a part
 * that is not drawn here cannot exist and an arrow that is not drawn here
 * cannot be imported. Changing it is changing the architecture: the owner says
 * yes first.
 */
export interface Part {
  readonly folder: string;
  /** Other parts this one may import. Nothing else. */
  readonly mayUse: readonly string[];
  /** Pure: no files, network, clock, chance or process. The same input gives the same answer. */
  readonly pure: boolean;
  /** Only a part that serves one agent may name it. */
  readonly namesAgents: boolean;
  /** Libraries from npm this part may import. A new one needs the owner's yes. */
  readonly libraries: readonly string[];
}

const AGENTS = ['claude-code', 'codex'] as const;

function agent(name: string): Part {
  return { folder: `agents/${name}`, mayUse: ['core'], pure: false, namesAgents: true, libraries: [] };
}

/** `up` keeps a terminal without a screen for every agent: it answers the program and draws a page that comes late. */
const TERMINAL_WITHOUT_SCREEN = ['@xterm/headless', '@xterm/addon-serialize', '@xterm/addon-unicode11'];

/** The page shows files: an editor with the colours of its languages, what has changed between two texts, and documents. */
const FILES_ON_THE_PAGE = ['@codemirror/*', '@lezer/highlight', 'diff', 'markdown-it'];

export const PARTS: Readonly<Record<string, Part>> = {
  core: { folder: 'packages/core', mayUse: [], pure: true, namesAgents: false, libraries: [] },
  envelope: { folder: 'packages/envelope', mayUse: [], pure: true, namesAgents: false, libraries: [] },
  protocol: { folder: 'packages/protocol', mayUse: ['core', 'envelope'], pure: true, namesAgents: false, libraries: [] },
  ...Object.fromEntries(AGENTS.map((name) => [name, agent(name)])),
  // For tests only: stand-ins, and the exam every agent has to pass.
  testkit: { folder: 'packages/testkit', mayUse: ['core', 'envelope', 'protocol'], pure: false, namesAgents: false, libraries: ['vitest'] },
  up: { folder: 'apps/up', mayUse: ['core', 'envelope', 'protocol', ...AGENTS], pure: false, namesAgents: false, libraries: ['node-pty', 'ws', ...TERMINAL_WITHOUT_SCREEN] },
  panel: { folder: 'apps/panel', mayUse: ['core', 'envelope', 'protocol'], pure: false, namesAgents: false, libraries: ['@angular/*', '@xterm/*', 'rxjs', 'tslib', ...FILES_ON_THE_PAGE] },
  // The relay sees envelopes and nothing else: it has neither the key nor the code that opens a letter.
  relay: { folder: 'apps/relay', mayUse: ['envelope'], pure: false, namesAgents: false, libraries: ['ws'] },
};

/** The one file of a common part that names the agents: the list of those the program knows. */
export const LIST_OF_AGENTS = 'apps/up/src/agents.ts';

/** The one part whose tests need the Angular compiler. */
export const PAGE = 'apps/panel';

/** The part a file belongs to, by its path from the root of the repository; null when it belongs to none. */
export function partOf(file: string): string | null {
  const found = Object.entries(PARTS).find(([, part]) => file.startsWith(`${part.folder}/`));
  return found === undefined ? null : found[0];
}

/** Words that belong to one agent or one process and so may not appear in the common parts. */
export const NAMES_OF_AGENTS = /claude|codex|opencode|anthropic|openai|openspec/iu;

/** Which system this is one folder knows, and nobody else asks. */
export const FOLDER_OF_SYSTEMS = 'apps/up/src/system';
export const NAMES_OF_SYSTEMS = /^platform$|win32|darwin|powershell|osascript/iu;

/** A part may not loosen for itself what is agreed for all. */
const RULES_OF_A_PART = ['tsconfig.json', 'angular.json', 'vitest.config.ts'];

/** Files that ARE the rules. The agent may propose a change; the owner answers. */
export const RULE_FILES: readonly string[] = [
  'CLAUDE.md', 'docs/PRODUCT.md', 'docs/DESIGN.md', 'docs/SECURITY.md', 'eslint.config.mjs', 'knip.json', 'package.json', 'pnpm-workspace.yaml', 'tsconfig.base.json', 'tsconfig.json', 'vitest.config.ts',
  ...Object.values(PARTS).flatMap((part) => RULES_OF_A_PART.map((name) => `${part.folder}/${name}`)),
];
export const RULE_FOLDERS: readonly string[] = ['.claude/', '.githooks/', '.github/', '.harness/', 'harness/'];

/** A workaround carries a date; when it passes, the check goes red. */
export const MOST_WORKAROUNDS = 3;

/** Who signs the commits of the public repository. */
export const AUTHOR = 'cpp <>';
