/** What a person can press or read, found by the words on it. */
export function findIn(root: HTMLElement, selector: string, words: string): HTMLElement {
  const found = [...root.querySelectorAll<HTMLElement>(selector)].find((element) => element.textContent.includes(words));
  if (found === undefined) throw new Error(`There is no ${selector} "${words}" in: ${root.textContent}`);
  return found;
}

/** The list as it is read, row by row. */
export const rowsIn = (root: HTMLElement): readonly string[] => [...root.querySelectorAll('g-terminal-list li:not(.gather)')].map((row) => [...row.querySelectorAll('span')].filter((part) => part.children.length === 0).map((part) => part.textContent).join(' '));

/** What is typed now goes to an agent. */
export const inTheTerminal = (): boolean => document.activeElement?.classList.contains('xterm-helper-textarea') ?? false;
