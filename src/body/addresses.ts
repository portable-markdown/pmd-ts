import { isAsciiDigit, isAsciiLetter, isControl } from "./characters.ts";
import { readEntities } from "./escapes.ts";

/** An address between `<` and `>`: its text, its target, and where it ends. */
interface Address {
  text: string;
  target: string;
  end: number;
}

/**
 * Reads the address that starts with the `<` at `at`, by CommonMark's autolinks.
 * It is found by what is written, and a character by name or by number in it is
 * read after that (section 3.3).
 */
export function readAddress(source: string, at: number): Address | undefined {
  const start = at + 1;
  const endAsUri = endOfUri(source, start);
  const end = endAsUri ?? endOfEmail(source, start);
  if (end === undefined || source[end] !== ">") return undefined;
  const text = readEntities(source.slice(start, end));
  const target = endAsUri === undefined ? `mailto:${text}` : text;
  return { text, target, end: end + 1 };
}

/** Where the scheme of a URI ends, after its colon: 2 to 32 characters. */
function endOfScheme(source: string, start: number): number | undefined {
  if (!isAsciiLetter(source.charCodeAt(start))) return undefined;
  let end = start + 1;
  while (end - start < 32 && isSchemeCharacter(source.charCodeAt(end))) end++;
  return end - start >= 2 && source[end] === ":" ? end + 1 : undefined;
}

function isSchemeCharacter(code: number): boolean {
  return (
    isAsciiLetter(code) || isAsciiDigit(code) || code === 0x2b || code === 0x2e || code === 0x2d
  );
}

function endOfUri(source: string, start: number): number | undefined {
  let end = endOfScheme(source, start);
  if (end === undefined) return undefined;
  while (end < source.length && isUriCharacter(source.charCodeAt(end))) end++;
  return end;
}

function isUriCharacter(code: number): boolean {
  return !isControl(code) && code !== 0x20 && code !== 0x3c && code !== 0x3e;
}

const localMarks = new Set(
  Array.from(".!#$%&'*+/=?^_`{|}~-", (character) => character.charCodeAt(0)),
);

function endOfEmail(source: string, start: number): number | undefined {
  let at = start;
  while (isLocalCharacter(source.charCodeAt(at))) at++;
  if (at === start || source[at] !== "@") return undefined;
  do {
    const end = endOfLabel(source, at + 1);
    if (end === undefined) return undefined;
    at = end;
  } while (source[at] === ".");
  return at;
}

function isLocalCharacter(code: number): boolean {
  return isAsciiLetter(code) || isAsciiDigit(code) || localMarks.has(code);
}

/**
 * Where one part of a domain ends: 1 to 63 letters, digits and hyphens, with
 * no hyphen at either end.
 */
function endOfLabel(source: string, start: number): number | undefined {
  let end = start;
  while (isLabelCharacter(source.charCodeAt(end))) end++;
  const isShort = end > start && end - start <= 63;
  return isShort && source[start] !== "-" && source[end - 1] !== "-" ? end : undefined;
}

function isLabelCharacter(code: number): boolean {
  return isAsciiLetter(code) || isAsciiDigit(code) || code === 0x2d;
}
