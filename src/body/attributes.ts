import type { Attributes } from "../tree.ts";
import {
  isAsciiDigit,
  isAsciiLetter,
  isLetterOrDigit,
  isSpaceOrTab,
  skipSpaces,
} from "./characters.ts";
import { isEscape, readEscapes } from "./escapes.ts";

/** An attribute block, and where it ends: after its closing brace. */
export interface AttributeBlock {
  attributes: Attributes;
  end: number;
}

/**
 * Reads the attribute block that starts with the brace at `at` (section
 * 3.2). Gives nothing if what stands there is not valid attribute syntax,
 * and so is text.
 *
 * A block may be empty. Its parts come in any order, with spaces or tabs
 * between two of them, and there may be some before the first and after the
 * last. `id=x` is another way to write `#x`, and `class="a b"` one to write
 * `.a .b`. Either stays a key if it says anything else, or if there is an id
 * already, and that is an error.
 */
export function readAttributes(text: string, at: number): AttributeBlock | undefined {
  if (text[at] !== "{") return undefined;
  const ids: string[] = [];
  const classes: string[] = [];
  const keys = new Set<string>();
  const values = new Map<string, string>();
  let next = skipSpaces(text, at + 1);
  while (text[next] !== "}") {
    const mark = text[next];
    if (mark === "#" || mark === ".") {
      const end = endOfName(text, next + 1);
      if (end === next + 1) return undefined;
      (mark === "#" ? ids : classes).push(text.slice(next + 1, end));
      next = end;
    } else {
      const entry = readEntry(text, next);
      if (entry === undefined || keys.has(entry.key)) return undefined;
      const { key, value } = entry;
      keys.add(key);
      const given = key === "class" ? classesIn(value) : undefined;
      if (given === undefined) values.set(key, value);
      else for (const name of given) classes.push(name);
      next = entry.end;
    }
    if (text[next] !== "}" && !isSpaceOrTab(text.charCodeAt(next))) return undefined;
    next = skipSpaces(text, next);
  }
  if (ids.length > 1) return undefined;
  const id = values.get("id");
  if (id !== undefined && ids.length === 0 && isName(id)) {
    ids.push(id);
    values.delete("id");
  }
  const attributes: Attributes = {};
  if (ids[0] !== undefined) attributes.id = ids[0];
  if (classes.length > 0) attributes.classes = classes;
  if (values.size > 0) attributes.attrs = Object.fromEntries(values);
  return { attributes, end: next + 1 };
}

/**
 * Reads the attribute block at `at` if there is one and nothing but spaces
 * and tabs follows it.
 */
export function readLastAttributes(text: string, at: number): Attributes | undefined {
  const block = readAttributes(text, at);
  const isLast = block !== undefined && skipSpaces(text, block.end) === text.length;
  return isLast ? block.attributes : undefined;
}

function readEntry(
  text: string,
  at: number,
): { key: string; value: string; end: number } | undefined {
  const equals = endOfKey(text, at);
  if (equals === at || text[equals] !== "=") return undefined;
  const key = text.slice(at, equals);
  const mark = text[equals + 1];
  if (mark === '"' || mark === "'") {
    const start = equals + 2;
    const end = endOfQuoted(text, start, mark);
    if (end === undefined) return undefined;
    return { key, value: readValue(text.slice(start, end)), end: end + 1 };
  }
  const start = equals + 1;
  const end = endOfValue(text, start);
  // A value with nothing in it has its quotes.
  return end === start ? undefined : { key, value: readValue(text.slice(start, end)), end };
}

/**
 * What a value says. A backslash and a character by name or by number are read
 * in it as in text, and a line feed that is written so is a space (section 3.2).
 */
function readValue(written: string): string {
  return readEscapes(written).replaceAll("\n", " ");
}

/**
 * The classes that the value of the key `class` gives, with spaces or tabs
 * between them and around them, or nothing if it holds anything else (section
 * 3.2).
 */
function classesIn(value: string): string[] | undefined {
  const names = value.split(/[ \t]+/).filter((name) => name !== "");
  return names.every(isName) ? names : undefined;
}

/** Whether a text is an id or a class. */
function isName(text: string): boolean {
  return text !== "" && endOfName(text, 0) === text.length;
}

/**
 * Where an id or a class ends that starts at `at`. It is made of letters and
 * digits of any script, `_`, `:` and `-` (section 3.2).
 */
function endOfName(text: string, at: number): number {
  let end = at;
  let character = text.codePointAt(end);
  while (character !== undefined && isOfName(character)) {
    end += character > 0xffff ? 2 : 1;
    character = text.codePointAt(end);
  }
  return end;
}

function isOfName(character: number): boolean {
  return isLetterOrDigit(character) || isOfKey(character) || character === 0x3a;
}

/**
 * Where a key ends that starts at `at`. It is a letter of ASCII, and then
 * letters and digits of ASCII, `_` and `-`.
 * The specification does not say this yet.
 */
function endOfKey(text: string, at: number): number {
  if (!isAsciiLetter(text.charCodeAt(at))) return at;
  let end = at + 1;
  while (isOfKey(text.charCodeAt(end))) end++;
  return end;
}

function isOfKey(code: number): boolean {
  return isAsciiLetter(code) || isAsciiDigit(code) || code === 0x5f || code === 0x2d;
}

/**
 * Where a value ends that starts at `at` and has no quotes around it. It holds
 * no space, tab, `"` or brace, not after a backslash either (section 3.2). It
 * can hold a single quote, though not as its first character, which would start
 * a quoted value.
 */
function endOfValue(text: string, at: number): number {
  let end = at;
  while (end < text.length && !noValueHolds.has(text[end] ?? "")) end++;
  return end;
}

const noValueHolds = new Set([" ", "\t", "\n", '"', "{", "}"]);

/**
 * Where a value ends that starts at `at` and has this quote around it: before
 * the next one that has no backslash in front (section 3.2).
 */
function endOfQuoted(text: string, at: number, mark: string): number | undefined {
  for (let end = at; end < text.length && text[end] !== "\n"; end++) {
    if (text[end] === mark) return end;
    if (isEscape(text, end)) end++;
  }
  return undefined;
}
