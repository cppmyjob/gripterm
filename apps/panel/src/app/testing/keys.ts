/** Keys that are not letters or digits, by their place on the keyboard. */
const NAMED: Readonly<Record<string, number>> = { Enter: 13, Escape: 27, PageUp: 33, PageDown: 34, ArrowLeft: 37, ArrowUp: 38, ArrowDown: 40, F6: 117 };
const LETTER_OR_DIGIT = /^(?:Key|Digit)(.)$/u;

/** A key as it is pressed. The terminal library still finds it by its old number, so it gets one. */
export function keyDown(code: string, held: KeyboardEventInit = {}): KeyboardEvent {
  const sign = LETTER_OR_DIGIT.exec(code)?.[1];
  const event = new KeyboardEvent('keydown', { code, key: sign?.toLowerCase() ?? code, bubbles: true, cancelable: true, ...held });
  Object.defineProperty(event, 'keyCode', { value: sign?.charCodeAt(0) ?? NAMED[code] ?? 0 });
  return event;
}
