/** The names by which the page calls its colours, beside the paper of the window. A theme may name any of them, and what it does not name follows from the others. */
export const WINDOW_NAMES = [
  // What lies on the paper, and what is chosen there. The bar is above, and a button on it may be pressed.
  'side', 'field', 'pick', 'bar', 'bar-hot', 'on-bar',
  // Words, those that matter less, those that call the person, and those that say that somebody works.
  'ink', 'dim', 'idle', 'calls', 'work',
  // A little lighter than whatever lies below, and the shade of what lies over everything.
  'veil', 'veil-thin', 'veil-hot', 'shade', 'shade-light', 'shade-deep', 'shade-carried',
  // Lines that only part something, and edges by which somebody knows what they can write in, press or carry.
  'line', 'line-part', 'line-column', 'edge', 'edge-field', 'edge-hold',
  // The board: a stage, one where the card was, the way from one to the next, the column of the person, a card, and the line that stands for one somewhere else.
  'stage', 'been', 'way', 'own', 'own-veil', 'card', 'card-hot', 'call-edge', 'stub',
  // A line with a mistake in it, what has come and gone, and the colours of git.
  'bad', 'plus', 'minus', 'git-new', 'git-added', 'git-changed', 'git-clash', 'git-ignored',
  // A text in the editor, the words of a program in it, and a file whose icon has no colour of its own.
  'here', 'marked', 'hit', 'hit-now', 'come-line', 'come', 'gone-line', 'gone',
  'c-word', 'c-text', 'c-number', 'c-note', 'c-does', 'c-kind', 'c-field', 'file',
] as const;
export type WindowName = (typeof WINDOW_NAMES)[number];

/** Those that let shine through what is below. */
const THIN: ReadonlySet<string> = new Set<WindowName>(['veil', 'veil-thin', 'veil-hot', 'shade', 'shade-light', 'shade-deep', 'shade-carried', 'own-veil', 'here', 'marked', 'hit', 'come-line', 'come', 'gone-line', 'gone']);
export const isThin = (name: string): boolean => THIN.has(name);

/** The sixteen that a program in a terminal can name, as Windows Terminal calls them. */
export const TERMINAL_NAMES = ['black', 'red', 'green', 'yellow', 'blue', 'purple', 'cyan', 'white', 'brightBlack', 'brightRed', 'brightGreen', 'brightYellow', 'brightBlue', 'brightPurple', 'brightCyan', 'brightWhite'] as const;
export type TerminalName = (typeof TERMINAL_NAMES)[number];
