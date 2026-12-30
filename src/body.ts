import { BlockReader } from "./body/blocks.ts";
import { readInlines } from "./body/inlines.ts";
import { Line } from "./body/line.ts";
import type { Report } from "./problem.ts";
import type { Block } from "./tree.ts";

/**
 * Reads the text of the body, or of the comments section, which is written
 * in the same syntax. `line` is the line of the file on which `text` starts.
 * Every line of the text ends with a line feed, but the last one may go
 * without.
 */
export function readBody(text: string, line: number, report: Report): Block[] {
  const reader = new BlockReader(report);
  for (const [index, written] of linesOf(text).entries()) {
    reader.readLine(new Line(written, line + index));
  }
  reader.end();
  for (const unread of reader.unread) readInlines(unread, reader.definitions, report);
  reader.definitions.reportUnused();
  return reader.blocks;
}

function linesOf(text: string): string[] {
  // The character U+0000 is U+FFFD, as in CommonMark, and is no error.
  // The specification does not say this yet.
  const lines = text.replaceAll("\0", "\u{fffd}").split("\n");
  if (lines.at(-1) === "") lines.pop();
  return lines;
}
