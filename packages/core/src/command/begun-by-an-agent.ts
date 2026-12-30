/** With this the program of an agent runs a line in the console of the computer. */
const CONSOLE = '!';
const COMMAND = /^\/(\S+)/u;
const LIKE_A_SENTENCE = /^[\p{L}\p{N}]/u;

/**
 * Why no agent may set another one to this; null when it may. The person writes there
 * whatever they like, but an agent may have been talked into it. `guarded` are the commands
 * of the new one that change what belongs to the person, and undefined when nobody knows them.
 */
export function notForAnAgent(words: string, guarded: ReadonlySet<string> | undefined): string | null {
  if (words === '') return null;
  if (guarded === undefined) return LIKE_A_SENTENCE.test(words) ? null : 'For this agent the first words have to begin with a letter or a digit.';
  if (words.startsWith(CONSOLE)) return `The first words cannot begin with "${CONSOLE}": the agent would run them at once, without a question. Write what is to be done instead.`;
  const [, command = ''] = COMMAND.exec(words) ?? [];
  return guarded.has(command.toLowerCase()) ? `The first words cannot begin with "/${command}": it changes the settings, the account or the rights of the person. Tell them what you wanted it for.` : null;
}
