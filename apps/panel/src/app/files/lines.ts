/** The first and the last line a person is in, counted from one. */
export type Lines = readonly [number, number];

/** As a compiler writes it after a path. */
export const asEnding = ([first, last]: Lines): string => (first === last ? `:${first}` : `:${first}-${last}`);

/** The line in which that piece of a document begins. */
export function lineAt(node: Node | null): number | null {
  const piece = (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>('[data-line]') ?? null;
  return piece === null ? null : Number(piece.dataset.line) + 1;
}

/** The lines of a document that are marked, from the piece where that begins to the one where it ends. */
export function markedLines(document: HTMLElement): Lines | null {
  const selection = document.ownerDocument.getSelection();
  if (selection === null || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  const texts = document.ownerDocument.createTreeWalker(document, NodeFilter.SHOW_TEXT);
  const lines: number[] = [];
  while (texts.nextNode()) {
    const { currentNode: text } = texts;
    // Three clicks mark a piece whole and end at the beginning of the next one. Nothing is marked there.
    const isMarked = range.intersectsNode(text) && !(text === range.endContainer && range.endOffset === 0);
    const line = isMarked ? lineAt(text) : null;
    if (line !== null) lines.push(line);
  }
  const [first, last] = [lines[0], lines.at(-1)];
  return first === undefined || last === undefined ? null : [first, last];
}
