/** Whether a text is digits and nothing else, one at least. */
export function isDigits(text: string): boolean {
  return text !== "" && !/[^0-9]/.test(text);
}

/**
 * Whether a text is a whole number from 0 in its shortest form, with no zero
 * before another digit. The numbers in the attributes of a `table` directive
 * and of its `column` lines are written so.
 * The specification does not say this yet.
 */
export function isWholeNumber(text: string): boolean {
  return isDigits(text) && (text === "0" || !text.startsWith("0"));
}
