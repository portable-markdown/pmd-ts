import { entities } from "../data/entities.ts";
import { isAsciiDigit, isAsciiLetter, isAsciiPunctuation } from "./characters.ts";

let named: Map<string, string> | undefined;
let longestName = 0;

function readNames(): Map<string, string> {
  const read = new Map<string, string>();
  for (const entry of entities.split(/\s/)) {
    const [name = "", characters = ""] = entry.split(":");
    if (name === "") continue;
    const numbers = characters.split("+").map((digits) => Number.parseInt(digits, 16));
    read.set(name, String.fromCodePoint(...numbers));
    longestName = Math.max(longestName, name.length);
  }
  return read;
}

/** What is read at a place of a text, and where it ends. */
export interface Characters {
  text: string;
  end: number;
}

/**
 * Reads a character by name or by number, such as `&copy;` or `&#169;`, at
 * the ampersand at `at` (section 3.3).
 */
export function readEntity(source: string, at: number): Characters | undefined {
  return source[at + 1] === "#" ? readNumbered(source, at + 2) : readNamed(source, at + 1);
}

function readNamed(source: string, at: number): Characters | undefined {
  named ??= readNames();
  let end = at;
  while (end - at < longestName && isLetterOrDigitOfName(source.charCodeAt(end))) end++;
  if (source[end] !== ";") return undefined;
  const text = named.get(source.slice(at, end));
  return text === undefined ? undefined : { text, end: end + 1 };
}

function isLetterOrDigitOfName(code: number): boolean {
  return isAsciiLetter(code) || isAsciiDigit(code);
}

function readNumbered(source: string, at: number): Characters | undefined {
  const isHexadecimal = source[at] === "x" || source[at] === "X";
  const start = isHexadecimal ? at + 1 : at;
  const mostDigits = isHexadecimal ? 6 : 7;
  const isDigit = isHexadecimal ? isHexadecimalDigit : isAsciiDigit;
  let end = start;
  while (end - start < mostDigits && isDigit(source.charCodeAt(end))) end++;
  if (end === start || source[end] !== ";") return undefined;
  const number = Number.parseInt(source.slice(start, end), isHexadecimal ? 16 : 10);
  return { text: characterOf(number), end: end + 1 };
}

function isHexadecimalDigit(code: number): boolean {
  return isAsciiDigit(code) || (code >= 0x61 && code <= 0x66) || (code >= 0x41 && code <= 0x46);
}

function characterOf(number: number): string {
  const isSurrogate = number >= 0xd800 && number <= 0xdfff;
  const isCharacter = number !== 0 && number <= 0x10ffff && !isSurrogate;
  return isCharacter ? String.fromCodePoint(number) : "\u{fffd}";
}

/**
 * Reads the characters by name and by number in an address, where a backslash
 * is a character like any other.
 */
export function readEntities(source: string): string {
  let text = "";
  let start = 0;
  let at = source.indexOf("&");
  while (at !== -1) {
    const entity = readEntity(source, at);
    if (entity !== undefined) {
      text += source.slice(start, at) + entity.text;
      start = entity.end;
    }
    at = source.indexOf("&", entity?.end ?? at + 1);
  }
  return text + source.slice(start);
}

/** Whether a backslash at `at` takes the meaning from the character after it. */
export function isEscape(source: string, at: number): boolean {
  return source[at] === "\\" && isAsciiPunctuation(source.charCodeAt(at + 1));
}

/**
 * Reads the escapes and the characters by name and by number in a target, a
 * title, an info string or the value of an attribute.
 */
export function readEscapes(source: string): string {
  let text = "";
  let start = 0;
  let at = 0;
  while (at < source.length) {
    if (isEscape(source, at)) {
      text += source.slice(start, at);
      start = at + 1;
      at += 2;
      continue;
    }
    const entity = source[at] === "&" ? readEntity(source, at) : undefined;
    if (entity === undefined) {
      at++;
      continue;
    }
    text += source.slice(start, at) + entity.text;
    start = entity.end;
    at = entity.end;
  }
  return text + source.slice(start);
}
