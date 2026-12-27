import { claudeCode } from '@gripterm/claude-code';
import { codex } from '@gripterm/codex';
import type { Agent } from '@gripterm/core';

/** The agents this program knows, in the order a person sees them. The only place of the common code that names them. */
export const AGENTS: readonly Agent[] = [claudeCode, codex];
