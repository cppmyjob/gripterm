/** What the browser is told that somebody drags. Only a terminal knows it, so no field and no other program takes it for a text. */
const A_FILE = 'application/x-gripterm-file';

/** A path as an agent reads it: one with a space in it would be two words. */
export const asWords = (path: string): string => (/\s/u.test(path) ? `"${path}"` : path);

export function carry({ dataTransfer }: DragEvent, path: string): void {
  dataTransfer?.setData(A_FILE, path);
  if (dataTransfer !== null) dataTransfer.effectAllowed = 'copy';
}

export const carries = ({ dataTransfer }: DragEvent): boolean => dataTransfer?.types.includes(A_FILE) ?? false;

/** Files of another program. What they are is told only when they are let go. */
export const bringsFiles = ({ dataTransfer }: DragEvent): boolean => dataTransfer?.types.includes('Files') ?? false;

/** The words for an agent. */
export const carried = ({ dataTransfer }: DragEvent): string => asWords(dataTransfer?.getData(A_FILE) ?? '');
