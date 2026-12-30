/** How many characters of the file a message quotes at most. */
const MOST = 60;

/**
 * A piece of the file as a message quotes it. A long one is cut: many links
 * can name one long target, and each of them can have an error. In place of a
 * control character is U+FFFD, so that a message is one line of plain text. An
 * empty one is shown as an attribute has it, since nothing would not be seen.
 */
export function quoted(text: string): string {
  if (text === "") return '`""`';
  const cut = text.length > MOST;
  const end = cut && isFirstHalf(text.charCodeAt(MOST - 1)) ? MOST - 1 : MOST;
  const shown = text.slice(0, end).replace(/[\u0000-\u001f\u007f-\u009f]/g, "\u{FFFD}");
  return `\`${shown}${cut ? "…" : ""}\``;
}

/** Whether a unit of UTF-16 is the first of the two that make a character. */
function isFirstHalf(unit: number): boolean {
  return unit >= 0xd800 && unit <= 0xdbff;
}
