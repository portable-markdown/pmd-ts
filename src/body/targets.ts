import { foldCase, isControl, skipSpacesAndLineEnds, isSpaceTabOrLineEnd } from "./characters.ts";
import { isEscape, readEscapes } from "./escapes.ts";

/** How deep the parentheses of a target may nest (section 3.3, Targets). */
const deepestParentheses = 8;

/** How many characters the name of a definition may have (section 5). */
const longestName = 999;

/** What is read at a place of a text, and where it ends. */
interface Found {
  text: string;
  end: number;
}

/** Where a link or an image leads. */
export interface Destination {
  target: string;
  title?: string;
}

/**
 * The target with the title that is written after it. A title with nothing in
 * it is none. The specification does not say this yet.
 */
export function withTitle(target: string, title: string): Destination {
  return title === "" ? { target } : { target, title };
}

/**
 * Reads the target at `at`, as it is written or between `<` and `>`. It may
 * be empty.
 */
export function readTarget(source: string, at: number): Found | undefined {
  return source[at] === "<" ? readEnclosedTarget(source, at + 1) : readPlainTarget(source, at);
}

function readEnclosedTarget(source: string, start: number): Found | undefined {
  let at = start;
  while (at < source.length) {
    if (source[at] === ">") return { text: readEscapes(source.slice(start, at)), end: at + 1 };
    if (source[at] === "<" || source[at] === "\n") return undefined;
    at += isEscape(source, at) ? 2 : 1;
  }
  return undefined;
}

function readPlainTarget(source: string, start: number): Found | undefined {
  let open = 0;
  let at = start;
  while (at < source.length && source[at] !== " " && !isControl(source.charCodeAt(at))) {
    if (isEscape(source, at)) {
      at += 2;
      continue;
    }
    if (source[at] === "(") {
      open++;
      if (open > deepestParentheses) return undefined;
    } else if (source[at] === ")") {
      if (open === 0) break;
      open--;
    }
    at++;
  }
  return open === 0 ? { text: readEscapes(source.slice(start, at)), end: at } : undefined;
}

const titleEnds = new Map([
  ['"', '"'],
  ["'", "'"],
  ["(", ")"],
]);

/** Reads the title at `at`, with the marks around it (section 3.3, Titles). */
export function readTitle(source: string, start: number): Found | undefined {
  const mark = source[start] ?? "";
  const lastMark = titleEnds.get(mark);
  if (lastMark === undefined) return undefined;
  let at = start + 1;
  while (at < source.length) {
    if (source[at] === lastMark) {
      return { text: readEscapes(source.slice(start + 1, at)), end: at + 1 };
    }
    if (source[at] === mark) return undefined;
    at += isEscape(source, at) ? 2 : 1;
  }
  return undefined;
}

/**
 * Reads the target and the title in parentheses that follow the text of a
 * link or an image. The opening parenthesis is at `at`. A tab or a line end
 * parts the title from the target as a space does, and spaces, tabs and a line
 * end may stand after the title. The specification does not say this yet.
 */
export function readDestination(
  source: string,
  at: number,
): (Destination & { end: number }) | undefined {
  if (source[at] !== "(") return undefined;
  const target = readTarget(source, skipSpacesAndLineEnds(source, at + 1));
  if (target === undefined) return undefined;
  const next = skipSpacesAndLineEnds(source, target.end);
  if (source[next] === ")") return { target: target.text, end: next + 1 };
  if (next === target.end) return undefined;
  const title = readTitle(source, next);
  if (title === undefined) return undefined;
  const last = skipSpacesAndLineEnds(source, title.end);
  if (source[last] !== ")") return undefined;
  return { ...withTitle(target.text, title.text), end: last + 1 };
}

/**
 * Reads the name in brackets at `at`, as it stands in a definition and after
 * the text of a link. A bracket in it has a backslash before it (section 3.1,
 * Definitions). Brackets that hold only spaces or too many characters are no
 * name: `[a][ ]` is the link `[a]`, and text after it.
 * The specification does not say this yet.
 */
export function readBracketedName(source: string, at: number): Found | undefined {
  if (source[at] !== "[") return undefined;
  const start = at + 1;
  let next = start;
  while (next < source.length && source[next] !== "]") {
    if (source[next] === "[") return undefined;
    next += isEscape(source, next) ? 2 : 1;
  }
  if (source[next] !== "]") return undefined;
  const text = source.slice(start, next);
  return canBeName(text) ? { text, end: next + 1 } : undefined;
}

/** Whether a text is short enough for a name and holds more than spaces. */
export function canBeName(text: string): boolean {
  return skipSpacesAndLineEnds(text, 0) < text.length && countCharacters(text) <= longestName;
}

function countCharacters(text: string): number {
  let count = 0;
  for (const _ of text) count++;
  return count;
}

/**
 * The name in the one form that all its spellings share: the case of its
 * letters and the spaces between its words say nothing (section 3.1,
 * Definitions), and neither do the spaces at its ends.
 * The specification does not say this yet.
 */
export function sharedForm(name: string): string {
  const words: string[] = [];
  let at = skipSpacesAndLineEnds(name, 0);
  while (at < name.length) {
    let end = at;
    while (end < name.length && !isSpaceTabOrLineEnd(name.charCodeAt(end))) end++;
    words.push(name.slice(at, end));
    at = skipSpacesAndLineEnds(name, end);
  }
  return foldCase(words.join(" "));
}
