import type { Attributes } from "../tree.ts";
import { readLastAttributes } from "./attributes.ts";
import {
  isAsciiDigit,
  isLetterOrDigit,
  isNameCharacter,
  isSmallLetter,
  isSpaceOrTab,
  runLength,
  skip,
  skipSpaces,
  trim,
  trimEnd,
} from "./characters.ts";
import { readEscapes } from "./escapes.ts";
import { isBlankFrom } from "./line.ts";

// What a line starts, by what it holds after the spaces that indent it
// (section 3.1).

/** The level of the heading that the line is, if it is one. */
export function headingLevel(content: string): number | undefined {
  if (content[0] !== "#") return undefined;
  const level = runLength(content, 0);
  const isMarked = level === content.length || isSpaceOrTab(content.charCodeAt(level));
  return level <= 6 && isMarked ? level : undefined;
}

/** The text of a heading and what the attribute block at its end gives. */
interface HeadingText {
  text: string;
  attributes: Attributes;
}

/**
 * Takes the attribute block from the end of the last line of a heading. The
 * block starts after a space or a tab, or as the first character of the
 * heading. A line end does not count as that space, so that a block with the
 * last line of a longer heading to itself is text (section 3.2).
 */
export function readHeadingAttributes(line: string, isWholeHeading: boolean): HeadingText {
  for (let brace = line.indexOf("{"); brace !== -1; brace = line.indexOf("{", brace + 1)) {
    const mayStart = brace === 0 ? isWholeHeading : isSpaceOrTab(line.charCodeAt(brace - 1));
    const attributes = mayStart ? readLastAttributes(line, brace) : undefined;
    if (attributes !== undefined) return { text: trimEnd(line.slice(0, brace)), attributes };
  }
  return { text: trimEnd(line), attributes: {} };
}

/** The text of a heading of this level without the run of `#` that may close it. */
export function readHeading(content: string, level: number): HeadingText {
  const { text, attributes } = readHeadingAttributes(trim(content.slice(level)), true);
  let end = text.length;
  while (text[end - 1] === "#") end--;
  const isClosed = end === 0 || isSpaceOrTab(text.charCodeAt(end - 1));
  return { text: isClosed ? trimEnd(text.slice(0, end)) : text, attributes };
}

/** The level of the heading that the line makes of the paragraph above it. */
export function underlineLevel(content: string): 1 | 2 | undefined {
  if (content[0] !== "=" && content[0] !== "-") return undefined;
  if (!isBlankFrom(content, runLength(content, 0))) return undefined;
  return content[0] === "=" ? 1 : 2;
}

/** Whether the line is a rule: three or more of one mark, and nothing else but spaces. */
export function isRule(content: string): boolean {
  const mark = content[0];
  if (mark !== "-" && mark !== "*" && mark !== "_") return false;
  let count = 0;
  for (let at = 0; at < content.length; at++) {
    if (content[at] === mark) count++;
    else if (!isSpaceOrTab(content.charCodeAt(at))) return false;
  }
  return count >= 3;
}

/** The line that opens a code block. */
export interface Fence {
  mark: string;
  length: number;
  info: string;
}

export function readFence(content: string): Fence | undefined {
  const mark = content[0];
  if (mark !== "`" && mark !== "~") return undefined;
  const length = runLength(content, 0);
  const info = trim(content.slice(length));
  if (length < 3 || (mark === "`" && info.includes("`"))) return undefined;
  return { mark, length, info: readEscapes(info) };
}

export function closesFence(content: string, fence: Fence): boolean {
  if (content[0] !== fence.mark) return false;
  const length = runLength(content, 0);
  return length >= fence.length && isBlankFrom(content, length);
}

/** The mark that starts a list item. */
export interface ListMarker {
  /** `-`, `*`, `+`, `.` or `)`. A list has items with one of them. */
  mark: string;
  /** The number, if the list is ordered. */
  number?: number;
  width: number;
}

export function readListMarker(content: string): ListMarker | undefined {
  const mark = content[0];
  if (mark === "-" || mark === "*" || mark === "+") {
    return endsMarker(content, 1) ? { mark, width: 1 } : undefined;
  }
  let digits = 0;
  while (digits < 10 && isAsciiDigit(content.charCodeAt(digits))) digits++;
  const last = content[digits];
  if (digits === 0 || digits > 9 || (last !== "." && last !== ")")) return undefined;
  if (!endsMarker(content, digits + 1)) return undefined;
  return { mark: last, number: Number(content.slice(0, digits)), width: digits + 1 };
}

function endsMarker(content: string, at: number): boolean {
  return at === content.length || isSpaceOrTab(content.charCodeAt(at));
}

/**
 * Whether the box is ticked that the content of a list item starts with, if
 * it starts with one (section 3.1, Boxes).
 */
export function readBox(content: string): boolean | undefined {
  if (content[0] !== "[" || content[2] !== "]" || !endsMarker(content, 3)) return undefined;
  if (content[1] === "x" || content[1] === "X") return true;
  return isSpaceOrTab(content.charCodeAt(1)) ? false : undefined;
}

/** The line that opens a directive, or that is a leaf directive. */
interface DirectiveLine {
  name: string;
  attributes: Attributes;
  isLeaf: boolean;
}

/**
 * Three colons or more open a directive, and two are a leaf directive. Spaces
 * and tabs may stand after the colons, before the attribute block and at the
 * end, and none has to (section 3.1, Directives).
 */
export function readDirectiveLine(content: string): DirectiveLine | undefined {
  if (!content.startsWith("::")) return undefined;
  const colons = runLength(content, 0);
  const isLeaf = colons === 2;
  const nameStart = skipSpaces(content, colons);
  const nameEnd = skip(content, nameStart, isOfName);
  const name = content.slice(nameStart, nameEnd);
  if (name === "" || /^[0-9-]/.test(name)) return undefined;
  const next = skipSpaces(content, nameEnd);
  if (next === content.length) return { name, attributes: {}, isLeaf };
  const attributes = readLastAttributes(content, next);
  return attributes === undefined ? undefined : { name, attributes, isLeaf };
}

/**
 * The name of a directive is made of `a` to `z`, `0` to `9`, `-`, and letters
 * and digits that are not in ASCII. It does not start with `0` to `9` or with
 * `-` (section 3.1).
 */
function isOfName(character: number): boolean {
  return isNameCharacter(character) || (character > 0x7f && isLetterOrDigit(character));
}

/** Where the name of an inline directive ends that starts at `at`: `[a-z][a-z0-9-]*`. */
export function endOfInlineName(text: string, at: number): number | undefined {
  return isSmallLetter(text.charCodeAt(at)) ? skip(text, at, isNameCharacter) : undefined;
}

/** Whether the line is written as the lines are that open a directive and close one. */
export function startsWithColons(content: string): boolean {
  return content.startsWith(":::");
}

/**
 * Whether the line closes a directive: three or more colons and nothing else
 * (section 3.1). Spaces and tabs may follow them.
 * The specification does not say this yet.
 */
export function closesDirective(content: string): boolean {
  return startsWithColons(content) && isBlankFrom(content, runLength(content, 0));
}

/** Whether the line is two colons and nothing else, which closes nothing (section 3.1, Directives). */
export function isTwoColons(content: string): boolean {
  return content[0] === ":" && runLength(content, 0) === 2 && isBlankFrom(content, 2);
}

/**
 * A line of a code block between lines of backticks or tildes. A backslash
 * before `%PMD:` is there so that the line is no section marker (section 3.1,
 * Code blocks). The line is what the marks of a quote or a list item and the
 * indentation of the block leave of it, though none could be a marker then.
 * The specification does not say this yet.
 */
export function readCodeLine(line: string): string {
  if (line[0] !== "\\") return line;
  return line.startsWith("%PMD:", runLength(line, 0)) ? line.slice(1) : line;
}
