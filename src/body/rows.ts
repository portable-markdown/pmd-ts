import type { Attributes, Table } from "../tree.ts";
import { readLastAttributes } from "./attributes.ts";
import { skipSpaces, trim } from "./characters.ts";

/** A line that is a row of a table, taken apart at its pipes. */
export interface WrittenRow {
  /** What stands between the pipes, without the spaces around it. */
  cells: string[];
  hasPipe: boolean;
  startsWithPipe: boolean;
  /** Whether a pipe ends the row, or an attribute block after one does. */
  endsWithPipe: boolean;
  /** What the attribute block after the last pipe gives. */
  attributes?: Attributes;
}

/**
 * Takes a row apart, without the spaces that indent it. As in GitHub Flavored
 * Markdown, what is before the first pipe is a cell, and so is what is after
 * the last one, if there is anything (section 3.1, Tables).
 *
 * The attribute block of the row is the first one after the end of a cell that
 * goes to the end of the line, and a pipe in it is no pipe of the row. The pipe
 * that starts a row ends no cell. The specification does not say this yet.
 */
export function readRow(content: string): WrittenRow {
  const cells: string[] = [];
  const startsWithPipe = content.startsWith("|");
  const complete = { cells, startsWithPipe, endsWithPipe: true, hasPipe: true };
  let start = startsWithPipe ? 1 : 0;
  for (let pipe = nextPipe(content, start); pipe !== -1; pipe = nextPipe(content, start)) {
    cells.push(trim(content.slice(start, pipe)));
    start = pipe + 1;
    const next = skipSpaces(content, start);
    if (next === content.length) return complete;
    const attributes = readLastAttributes(content, next);
    if (attributes !== undefined) return { ...complete, attributes };
  }
  const last = trim(content.slice(start));
  if (last !== "") cells.push(last);
  return { cells, startsWithPipe, endsWithPipe: false, hasPipe: start > 0 };
}

/**
 * The next pipe that may end a cell. A pipe straight after a backslash is one
 * of the text (section 3.1, Tables), and so it is after two backslashes: the
 * first of them is no escape of the second here.
 * The specification does not say this yet.
 */
function nextPipe(content: string, from: number): number {
  let at = content.indexOf("|", from);
  while (at > 0 && content[at - 1] === "\\") at = content.indexOf("|", at + 1);
  return at;
}

/**
 * The alignment of the columns, if the line is a delimiter row. One with no
 * pipe is none.
 */
export function readDelimiterRow(content: string): Table["align"] | undefined {
  if (!mayBeDelimiterRow(content)) return undefined;
  const align: Table["align"] = [];
  for (const cell of readRow(content).cells) {
    const alignment = readAlignment(cell);
    if (alignment === undefined) return undefined;
    align.push(alignment);
  }
  return align.length > 0 ? align : undefined;
}

/** Whether the line has a pipe and nothing that a delimiter row does not have. */
function mayBeDelimiterRow(content: string): boolean {
  let hasPipe = false;
  for (let at = 0; at < content.length; at++) {
    if (content[at] === "|") hasPipe = true;
    else if (!delimiterRowHolds.has(content[at] ?? "")) return false;
  }
  return hasPipe;
}

const delimiterRowHolds = new Set(["-", ":", " ", "\t"]);

function readAlignment(cell: string): Table["align"][number] | undefined {
  const isLeft = cell.startsWith(":");
  const isRight = cell.endsWith(":");
  const hyphens = cell.slice(isLeft ? 1 : 0, isRight ? -1 : undefined);
  if (hyphens === "" || !isOnlyHyphens(hyphens)) return undefined;
  if (isLeft) return isRight ? "center" : "left";
  return isRight ? "right" : "none";
}

function isOnlyHyphens(text: string): boolean {
  for (let at = 0; at < text.length; at++) {
    if (text[at] !== "-") return false;
  }
  return true;
}
