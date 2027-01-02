import { invisible } from "./data/invisible.ts";
import { partsOf, type Parts } from "./parts.ts";
import type { Report } from "./problem.ts";
import { quoted } from "./quoted.ts";
import { textOf } from "./text.ts";
import type { Attributes, Block, Row } from "./tree.ts";

// The rule on hidden text at the end of section 4: no three invisible
// characters in a row, no tag character that is not in the emoji of a flag, and
// no control character but the tab and the line feed.

/** Section 4: a word or an emoji may need this many invisible characters in a row, and no more. */
const MOST_IN_A_ROW = 2;

/** The character that the emoji of a flag starts with, and the one that ends it. */
const BLACK_FLAG = 0x1f3f4;
const CANCEL_TAG = 0xe007f;

/** Characters in a row that are hidden text. */
interface Stretch {
  start: number;
  end: number;
  count: number;
  /**
   * A control character is a stretch of its own. Invisible characters in a row
   * are a `tag` if one of them is a tag character.
   */
  kind: "control" | "invisible" | "tag";
}

/**
 * Reports hidden text in the file as it is written (section 4), each stretch
 * of it on its line, and gives back the stretches that there are. A carriage
 * return is among them, and has an error of its own already (section 1).
 */
export function checkSourceForHiddenText(source: string, report: Report): ReadonlySet<string> {
  const written = new Set<string>();
  let line = 1;
  let counted = 0;
  for (const stretch of hiddenIn(source)) {
    const characters = source.slice(stretch.start, stretch.end);
    written.add(characters);
    if (characters === "\r") continue;
    line += lineFeedsIn(source, counted, stretch.start);
    counted = stretch.start;
    report(line, "hidden-text", messageFor("This line", stretch));
  }
  return written;
}

/** Whether a text has hidden text in it, or a carriage return. */
export function hasHiddenText(text: string): boolean {
  return !hiddenIn(text).next().done;
}

/** Checks a text that is on this line, or starts there. The name of the text is for the message. */
type Check = (text: string, line: number, name: string) => void;

/**
 * Reports hidden text in the text of the blocks as it is read (section 4).
 *
 * One place in the file is one error, and `written` are the stretches that the
 * file has as it is written. So only those are reported that do not stand in it
 * so: a character is written by its number, or there is markup between two.
 */
export function checkBlocksForHiddenText(
  blocks: readonly Block[],
  written: ReadonlySet<string>,
  report: Report,
): void {
  const check: Check = (text, line, name) => {
    for (const stretch of hiddenIn(text)) {
      if (written.has(text.slice(stretch.start, stretch.end))) continue;
      report(line, "hidden-text", messageFor(name, stretch));
    }
  };
  const parts = partsOf(blocks);
  for (const block of parts.blocks) checkBlock(block, check);
  for (const { part, line } of parts.directives) checkValues(part, line, check);
  checkLinks(parts.links, check);
}

function checkBlock(block: Block, check: Check): void {
  switch (block.type) {
    case "heading":
      checkValues(block, block.line, check);
      check(textOf(block.content), block.line, "The text of this heading");
      break;
    case "paragraph":
      check(textOf(block.content), block.line, "The text of this paragraph");
      break;
    case "directive":
      checkValues(block, block.line, check);
      break;
    case "code":
      check(block.info, block.line, "The info string of this code block");
      break;
    case "table":
      for (const row of [...block.head, ...block.rows]) {
        checkCells(row, check);
        checkValues(row, row.line, check);
      }
      break;
  }
}

/** Checks the values of the attributes of an element. */
function checkValues({ attrs = {} }: Attributes, line: number, check: Check): void {
  for (const [key, value] of Object.entries(attrs)) {
    check(value, line, `The value of ${quoted(key)}`);
  }
}

function checkCells({ cells, line }: Row, check: Check): void {
  for (const [index, cell] of cells.entries()) {
    if (Array.isArray(cell)) check(textOf(cell), line, `The text of cell ${index + 1}`);
  }
}

/**
 * Checks the targets, the titles and the alternative texts. Links with the
 * same target or title can have it from one definition, which is one place, so
 * that the first of them has the error.
 */
function checkLinks(links: Parts["links"], check: Check): void {
  const checked = new Set<string>();
  const checkOnce: Check = (text, line, name) => {
    if (checked.has(text)) return;
    checked.add(text);
    check(text, line, name);
  };
  for (const { part, line } of links) {
    const owner = part.type === "link" ? "a link" : "an image";
    if (!isAddress(part)) checkOnce(part.target, line, `The target of ${owner}`);
    if (part.title !== undefined) checkOnce(part.title, line, `The title of ${owner}`);
    if (part.type === "image") check(part.alt, line, `The alternative text of ${owner}`);
  }
}

/**
 * Whether the target is the text of the link too, as it is in an address
 * between `<` and `>`. Both are one place, which is checked with the text.
 */
function isAddress(part: Parts["links"][number]["part"]): boolean {
  if (part.type !== "link" || part.content.length !== 1) return false;
  const [text] = part.content;
  return text?.type === "text" && text.text === part.target;
}

function messageFor(place: string, { count, kind }: Stretch): string {
  const found = {
    control: "a control character",
    invisible: `${count} invisible characters in a row`,
    tag: "a tag character that is not in the emoji of a flag",
  };
  return `${place} has ${found[kind]}, which a program reads and a person does not see.`;
}

/** Every stretch of hidden text, from the first to the last. */
function* hiddenIn(text: string): Generator<Stretch> {
  let at = 0;
  while (at < text.length) {
    const character = text.codePointAt(at) ?? 0;
    if (isControl(character)) {
      yield { start: at, end: at + 1, count: 1, kind: "control" };
      at++;
    } else if (isInvisible(character)) {
      const stretch = invisibleFrom(text, at);
      if (stretch.kind === "tag" || stretch.count > MOST_IN_A_ROW) yield stretch;
      at = stretch.end;
    } else {
      at = endOfVisible(text, at);
    }
  }
}

/** The invisible characters in a row that start here. */
function invisibleFrom(text: string, start: number): Stretch {
  const stretch: Stretch = { start, end: start, count: 0, kind: "invisible" };
  for (let next = text.codePointAt(start); next !== undefined && isInvisible(next);) {
    stretch.count++;
    if (isTag(next)) stretch.kind = "tag";
    stretch.end += lengthOf(next);
    next = text.codePointAt(stretch.end);
  }
  return stretch;
}

/** Where the character ends that starts here. The emoji of a flag is taken with its tag characters. */
function endOfVisible(text: string, start: number): number {
  const character = text.codePointAt(start) ?? 0;
  const end = start + lengthOf(character);
  return character === BLACK_FLAG ? endOfFlag(text, end) : end;
}

/**
 * Where the emoji of a flag ends, from after its first character on. The tag
 * characters in it are three to seven that stand for small letters or digits,
 * and U+E007F. Without them the first character is an emoji of its own.
 */
function endOfFlag(text: string, start: number): number {
  let end = start;
  let count = 0;
  while (isTagOfLetterOrDigit(text.codePointAt(end) ?? 0)) {
    end += 2;
    count++;
  }
  const isFlag = count >= 3 && count <= 7 && text.codePointAt(end) === CANCEL_TAG;
  return isFlag ? end + 2 : start;
}

/** U+0000 to U+001F but the tab and the line feed, and U+007F to U+009F. */
function isControl(character: number): boolean {
  return character < 0x20
    ? character !== 0x09 && character !== 0x0a
    : character >= 0x7f && character <= 0x9f;
}

function isInvisible(character: number): boolean {
  // The ranges are in order, so the first that does not end before the character decides.
  for (const [first, last] of invisible) if (character <= last) return character >= first;
  return false;
}

function isTag(character: number): boolean {
  return character >= 0xe0000 && character <= CANCEL_TAG;
}

/** A tag character stands for the ASCII character whose number is less by 0xE0000. */
function isTagOfLetterOrDigit(character: number): boolean {
  return (
    (character >= 0xe0030 && character <= 0xe0039) || (character >= 0xe0061 && character <= 0xe007a)
  );
}

/** How many units of UTF-16 the character takes. */
function lengthOf(character: number): number {
  return character > 0xffff ? 2 : 1;
}

/** It looks no further than `to`: there can be many places in one long line. */
function lineFeedsIn(text: string, from: number, to: number): number {
  let count = 0;
  for (let at = from; at < to; at++) if (text.charCodeAt(at) === 0x0a) count++;
  return count;
}
