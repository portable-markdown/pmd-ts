import { foldingToMore, foldingToOne, punctuation, spaces, unseen } from "../data/unicode.ts";

// Characters are looked at by their numbers. The number at a place past the
// end of a text is NaN, which is in none of the classes below.

export function isAsciiLetter(code: number): boolean {
  return (code >= 0x61 && code <= 0x7a) || (code >= 0x41 && code <= 0x5a);
}

export function isAsciiDigit(code: number): boolean {
  return code >= 0x30 && code <= 0x39;
}

/** A small letter, a digit or a hyphen, which the name of an inline directive is made of. */
export function isNameCharacter(code: number): boolean {
  return isSmallLetter(code) || isAsciiDigit(code) || code === 0x2d;
}

export function isSmallLetter(code: number): boolean {
  return code >= 0x61 && code <= 0x7a;
}

export function isAsciiPunctuation(code: number): boolean {
  return (
    (code >= 0x21 && code <= 0x2f) ||
    (code >= 0x3a && code <= 0x40) ||
    (code >= 0x5b && code <= 0x60) ||
    (code >= 0x7b && code <= 0x7e)
  );
}

export function isControl(code: number): boolean {
  return code < 0x20 || code === 0x7f;
}

export function isSpaceOrTab(code: number): boolean {
  return code === 0x20 || code === 0x09;
}

export function isSpaceTabOrLineEnd(code: number): boolean {
  return isSpaceOrTab(code) || code === 0x0a;
}

/** Whitespace, as the rules of emphasis take it (section 3.3). */
export function isWhitespace(character: number): boolean {
  return (
    isSpaceTabOrLineEnd(character) ||
    character === 0x0c ||
    (character > 0x7f && isIn(spaces, character))
  );
}

/** Punctuation, as the rules of emphasis take it (section 3.3). */
export function isPunctuation(character: number): boolean {
  return character < 0x80 ? isAsciiPunctuation(character) : isIn(punctuation, character);
}

/**
 * A letter or a digit of any script (section 3.2): a character that can be seen
 * and is no punctuation and no symbol. So an accent that is a character of its
 * own is one, and so is a character that Unicode 16.0.0 does not have.
 */
export function isLetterOrDigit(character: number): boolean {
  return (
    isAsciiLetter(character) ||
    isAsciiDigit(character) ||
    (character > 0x7f && !isIn(punctuation, character) && !isIn(unseen, character))
  );
}

/** Looks for a character in a table of ranges, which are in order. */
function isIn(ranges: readonly number[], character: number): boolean {
  let low = 0;
  let high = ranges.length / 2;
  while (low < high) {
    const middle = (low + high) >> 1;
    const first = ranges[2 * middle] ?? 0;
    const last = ranges[2 * middle + 1] ?? 0;
    if (character >= first && character <= last) return true;
    if (character < first) high = middle;
    else low = middle + 1;
  }
  return false;
}

/** The number of the character that ends before `at`, or `undefined` at the start. */
export function characterBefore(text: string, at: number): number | undefined {
  if (at === 0) return undefined;
  const whole = at === 1 ? undefined : text.codePointAt(at - 2);
  return whole !== undefined && whole > 0xffff ? whole : text.charCodeAt(at - 1);
}

/** Where the characters that are of a class end, from `at` on. */
export function skip(text: string, at: number, isOfClass: (character: number) => boolean): number {
  let end = at;
  let character = text.codePointAt(end);
  while (character !== undefined && isOfClass(character)) {
    end += character > 0xffff ? 2 : 1;
    character = text.codePointAt(end);
  }
  return end;
}

/** Where the spaces and tabs that start at `at` end. */
export function skipSpaces(text: string, at: number): number {
  let end = at;
  while (isSpaceOrTab(text.charCodeAt(end))) end++;
  return end;
}

/** Where the spaces, tabs and line ends that start at `at` end. */
export function skipSpacesAndLineEnds(text: string, at: number): number {
  let end = at;
  while (isSpaceTabOrLineEnd(text.charCodeAt(end))) end++;
  return end;
}

/** The text without the spaces and tabs at its end. */
export function trimEnd(text: string): string {
  let end = text.length;
  while (end > 0 && isSpaceOrTab(text.charCodeAt(end - 1))) end--;
  return text.slice(0, end);
}

/** The text without the spaces and tabs at its start and at its end. */
export function trim(text: string): string {
  return trimEnd(text.slice(skipSpaces(text, 0)));
}

/** How many times the character at `at` stands there in a row. */
export function runLength(text: string, at: number): number {
  const code = text.charCodeAt(at);
  let end = at + 1;
  while (text.charCodeAt(end) === code) end++;
  return end - at;
}

let foldings: Map<number, string> | undefined;

function readFoldings(): Map<number, string> {
  const read = new Map<number, string>();
  for (let at = 0; at < foldingToOne.length; at += 4) {
    const [first = 0, last = 0, step = 1, distance = 0] = foldingToOne.slice(at, at + 4);
    for (let character = first; character <= last; character += step) {
      read.set(character, String.fromCodePoint(character + distance));
    }
  }
  for (const [character, ...folded] of foldingToMore) {
    read.set(character, String.fromCodePoint(...folded));
  }
  return read;
}

/**
 * The text by the full case folding of Unicode (section 3.1, Definitions), so
 * that case makes no difference. It is that of Unicode 16.0.0, like the classes
 * of characters above. The specification does not say this yet.
 */
export function foldCase(text: string): string {
  foldings ??= readFoldings();
  let folded = "";
  for (const character of text) {
    folded += foldings.get(character.codePointAt(0) ?? 0) ?? character;
  }
  return folded;
}
