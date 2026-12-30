/** A model of the newest kind sees no more of it before it looks for the tools. */
const LONGEST_LINE = 247;

/** What the program of an agent is told about a tool. */
export interface Tool {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: { readonly type: 'object'; readonly properties: Readonly<Record<string, unknown>>; readonly required: readonly string[]; readonly additionalProperties: false };
  readonly annotations: { readonly readOnlyHint: boolean; readonly destructiveHint: boolean; readonly idempotentHint: boolean; readonly openWorldHint: boolean };
}

interface For {
  /** The agents of this computer, by their short words. */
  readonly agents: readonly string[];
  /** The answers somebody waits for from this one; null when nobody does. */
  readonly expects: readonly string[] | null;
}

/** The first line an agent reads about Gripterm. What is expected of it comes first. */
export function instructionsFor(expects: readonly string[] | null): string {
  if (expects === null) return 'You run in Gripterm. When the person wants a terminal opened, or work handed to another agent, call open_terminal.';
  const words = expects.join(' or ');
  const long = `Whoever opened this terminal waits for one word: when this work is done, call answer with ${words}. To open a terminal for another agent, call open_terminal.`;
  return long.length <= LONGEST_LINE ? long : `This work done, call answer with ${expects.join(' ')}. open_terminal opens a terminal.`;
}

const openTerminal = (agents: readonly string[]): Tool => ({
  name: 'open_terminal',
  title: 'Open a terminal',
  description: 'Opens a terminal in the window of this person and starts an agent there. Call it yourself, not from a subagent. The new agent knows the instructions in its folder and the first words you give it, and nothing of this conversation: name the number of the task, and whatever the folder does not say. When you need to know what came of it, name the words you wait for in wait_for, not in first_words. When you need details, name a file they are to be written to.',
  inputSchema: {
    type: 'object',
    properties: {
      agent: { type: 'string', enum: agents, description: 'Which agent starts there' },
      folder: { type: 'string', description: 'The whole path of the folder it works in' },
      name: { type: 'string', description: 'What the terminal is called in the list: one line, at most 60 signs' },
      first_words: { type: 'string', description: 'What the agent does first, as a person would write it to it. Without them it waits for the person' },
      wait_for: { type: 'array', items: { type: 'string' }, maxItems: 8, description: 'The answers you wait for: one word each, for example passed and failed. Without them nobody tells you when it is done' },
    },
    required: ['agent', 'folder', 'name'],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: true },
});

const answer = (expects: readonly string[]): Tool => ({
  name: 'answer',
  title: 'Answer whoever opened this terminal',
  description: 'Says one of the words that whoever opened this terminal waits for. Call it yourself, not from a subagent, once, when this work is done. When none of the words fits, do not call it. After it do not end your turn with a question to the person that can wait.',
  inputSchema: { type: 'object', properties: { word: { type: 'string', enum: expects, description: 'The one that is right' } }, required: ['word'], additionalProperties: false },
  annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
});

export const toolsFor = ({ agents, expects }: For): readonly Tool[] => [openTerminal(agents), ...(expects === null ? [] : [answer(expects)])];
