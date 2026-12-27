import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

interface CodexProfile {
  /** An empty folder that becomes the whole memory of the program. */
  readonly home: string;
  readonly model: string;
  readonly trusted: readonly string[];
}

/** What the real Codex needs to run in a test and touch nothing of the person's. */
export function codexEnvironment({ home, model, trusted }: CodexProfile): Record<string, string> {
  mkdirSync(home, { recursive: true });
  writeFileSync(path.join(home, 'config.toml'), [
    'model = "gpt-5"',
    'model_provider = "local"',
    'check_for_update_on_startup = false',
    'approval_policy = "on-request"',
    'sandbox_mode = "read-only"',
    // A newer one fetches them from the network, and is still at it when the window has long been closed.
    '[features]',
    'plugins = false',
    '[model_providers.local]',
    'name = "local"',
    `base_url = "${model}"`,
    'wire_api = "responses"',
    ...trusted.flatMap((folder) => [`[projects.'${folder}']`, 'trust_level = "trusted"']),
    '',
  ].join('\n'));
  return { CODEX_HOME: home };
}
