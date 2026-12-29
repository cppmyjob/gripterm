import type headless from '@xterm/headless';

/** The same thing with some of its answers changed. The library keeps more behind it than its types say, so it is not made anew. */
function changed<T extends object>(thing: T, answers: Partial<T>): T {
  return new Proxy(thing, {
    get: (target, name) => {
      const answer: unknown = Reflect.get(name in answers ? answers : target, name);
      return typeof answer === 'function' ? answer.bind(target) as unknown : answer;
    },
  });
}

/** The rows of a buffer as far as the screen is wide. */
function asWideAs(cols: number, buffer: headless.IBuffer): headless.IBuffer {
  const cell = buffer.getNullCell();
  /** Something stands in this column, or the second half of a sign that is two columns wide. */
  const isTaken = (row: headless.IBufferLine, column: number): boolean => row.getCell(column, cell) !== undefined && (cell.getChars() !== '' || cell.getWidth() === 0);
  /** Only a full row goes on in the next one. A sign that is two columns wide may have found no room at its end. */
  const goesOnFrom = (before: headless.IBufferLine | undefined, row: headless.IBufferLine): boolean => before !== undefined
    && (isTaken(before, cols - 1) || (isTaken(before, cols - 2) && row.getCell(0, cell)?.getWidth() === 2));
  const lastOf = (row: headless.IBufferLine): number => {
    let column = cols;
    while (column > 0 && !isTaken(row, column - 1)) column -= 1;
    return column;
  };
  const getLine = (at: number): headless.IBufferLine | undefined => {
    const row = buffer.getLine(at);
    return row && {
      isWrapped: row.isWrapped && goesOnFrom(buffer.getLine(at - 1), row),
      length: Math.min(row.length, cols),
      getCell: (column, into) => row.getCell(column, into),
      // The library looks for the last sign beyond the edge too.
      translateToString: (trimRight = false, from = 0, to = cols) => row.translateToString(false, from, Math.min(to, trimRight ? lastOf(row) : cols)),
    };
  };
  return changed(buffer, { getLine });
}

/**
 * A terminal with the rows somebody sees in it.
 *
 * When a terminal gets narrower the library leaves the rows of a full screen as long as they
 * were, with everything that was beyond the edge. And a row that was the end of a long line
 * once is still known for that when other words have been written over both. Whoever draws a
 * picture by this puts hyphens into the rest of such a row to come to the next one, and
 * forgets them in the wrong place.
 */
export function asShown(terminal: headless.Terminal): headless.Terminal {
  const shown = (buffer: headless.IBuffer): headless.IBuffer => asWideAs(terminal.cols, buffer);
  return changed(terminal, {
    get buffer() {
      const { buffer } = terminal;
      return changed(buffer, {
        get active() { return shown(buffer.active); },
        get normal() { return shown(buffer.normal); },
        get alternate() { return shown(buffer.alternate); },
      });
    },
  });
}
