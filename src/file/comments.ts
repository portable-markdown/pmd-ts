import type { Report } from "../problem.ts";
import { OBJECT, textOf } from "../text.ts";
import type { Block, Directive } from "../tree.ts";
import { isDate, notADate } from "./date.ts";
import { isField } from "./form.ts";
import type { Content, Parts } from "../parts.ts";
import { passagesIn } from "./passages.ts";
import { quoted } from "../quoted.ts";

/** A passage that a comment quotes from a block, and the line of the comment. */
interface Quote {
  passage: string;
  line: number;
}

/** What the checks of a comment look up. */
interface Known {
  /** The comments by their ids. */
  comments: ReadonlyMap<string, Directive>;
  /** The innermost block that starts on each line of the body. */
  blocks: ReadonlyMap<number, Block>;
  /** The quotes from each block, to be looked for together. */
  quotes: Map<Block, Quote[]>;
}

/** Checks the comments section by sections 2.4 and 4, with the body that the comments are about. */
export function checkComments(section: Content, body: Content, report: Report): void {
  checkBlocks(section, report);
  checkDirectives(section.parts.directives, report);
  const comments = section.blocks.filter(isComment);
  const known: Known = { comments: byId(comments), blocks: byLine(body), quotes: new Map() };
  for (const comment of comments) {
    checkComment(comment, known, (message) => report(comment.line, "bad-comment", message));
  }
  for (const [block, quotes] of known.quotes) checkQuotes(block, quotes, report);
}

/**
 * The section holds comments and nothing else (section 2.4). HTML and a badly
 * written directive have an error of their own already, and what comes after
 * such a directive, up to the next comment, can be what it was to hold. One
 * fault is one error, so none of it has a second one.
 */
function checkBlocks({ blocks, badDirectives }: Content, report: Report): void {
  let isAfterBadDirective = false;
  for (const block of blocks) {
    if (isComment(block)) {
      isAfterBadDirective = false;
      continue;
    }
    isAfterBadDirective ||= badDirectives.has(block.line);
    if (isAfterBadDirective || block.type === "html") continue;
    report(
      block.line,
      "bad-comment",
      'The comments section holds `comment` directives and nothing else, each written as in `::: comment {by="Sam Lee"}`.',
    );
  }
}

/**
 * A comment holds no form field and no page reference (section 2.4). One that
 * is there has this error alone: what else is wrong with it is not looked at,
 * and its name is not one of the fields of the body.
 */
function checkDirectives(directives: Parts["directives"], report: Report): void {
  for (const { part, line } of directives) {
    if (isField(part.name) || part.name === "page") {
      report(
        line,
        "bad-comment",
        `A comment holds no form field and no page reference, so \`:${part.name}\` cannot be in one.`,
      );
    }
  }
}

/**
 * Whether a block of the section is a comment. A `comment` directive that is
 * in the content of another one is none: it has no meaning there, as it has
 * none in the body.
 * The specification does not say this yet.
 */
function isComment(block: Block): block is Directive {
  return block.type === "directive" && block.name === "comment";
}

/** The first comment with each id. */
function byId(comments: readonly Directive[]): Map<string, Directive> {
  return new Map(
    comments
      .toReversed()
      .flatMap((comment) => (comment.id === undefined ? [] : [[comment.id, comment]])),
  );
}

/**
 * The innermost block that starts on each line of the body, counted from 1
 * (section 2.4). A list item is no block, and neither is a row of a table.
 * The specification does not say this yet.
 */
function byLine({ parts, firstLine }: Content): Map<number, Block> {
  // A block comes before those in it, so the last one on a line is the innermost.
  return new Map(parts.blocks.map((block) => [block.line - firstLine + 1, block]));
}

/**
 * Checks the attributes of a comment (section 2.4). An empty `by` names
 * nobody, and an empty `quote` is no passage, so both are errors. A comment
 * that says nothing is none, and neither is an attribute that has no meaning
 * or a circle of replies.
 * The specification does not say this yet.
 */
function checkComment(comment: Directive, known: Known, bad: (message: string) => void): void {
  const { by, date, at, quote, re } = comment.attrs ?? {};
  if (!by) bad('A comment says who wrote it, as in `by="Sam Lee"`.');
  if (date !== undefined && !isDate(date)) bad(notADate(date));
  if (re !== undefined) {
    const other = known.comments.get(re);
    if (!other) bad(`No comment has the id ${quoted(re)}.`);
    else if (other === comment) bad(`The comment ${quoted(re)} is a reply to itself.`);
    if (at !== undefined || quote !== undefined) bad("A reply has no `at` and no `quote`.");
    return;
  }
  const block = at === undefined ? undefined : known.blocks.get(lineNumber(at));
  if (at !== undefined && !block) {
    bad(
      `No block of the body starts on line ${quoted(at)}, where line 1 is the one after \`%PMD:body\`.`,
    );
  }
  if (quote === undefined) return;
  if (at === undefined) {
    bad("A `quote` is of the block that `at` names, and the comment has no `at`.");
  } else if (quote === "" || quote.includes(OBJECT)) {
    bad(
      "A `quote` has one character at least, and none that stands for an image, a form field or a page reference.",
    );
  } else if (block) {
    const quotes = known.quotes.get(block) ?? [];
    if (quotes.length === 0) known.quotes.set(block, quotes);
    quotes.push({ passage: quote, line: comment.line });
  }
}

/**
 * The number of a line that is written in digits, or 0, which is no line.
 * There can be zeros before the number.
 * The specification does not say this yet.
 */
function lineNumber(text: string): number {
  return /[^0-9]/.test(text) ? 0 : Number(text);
}

function checkQuotes(block: Block, quotes: readonly Quote[], report: Report): void {
  const text = quotableText(block);
  const found = passagesIn(
    text ?? "",
    quotes.map(({ passage }) => passage),
  );
  for (const { passage, line } of quotes) {
    if (text === undefined) {
      report(
        line,
        "bad-comment",
        "A `quote` is of a paragraph, a heading or a table, and the block that `at` names is none of them.",
      );
    } else if (!found.has(passage)) {
      report(
        line,
        "bad-comment",
        `The block that \`at\` names does not have the text ${quoted(passage)}.`,
      );
    }
  }
}

/**
 * The text that a quote of the block is in (section 2.4), or nothing if the
 * block can have no quote. Between two cells of a table is a line feed, which
 * no quote has, so none is found across them. A `table` directive can have no
 * quote: the table in it starts on a line of its own.
 * The specification does not say this yet.
 */
function quotableText(block: Block): string | undefined {
  if (block.type === "paragraph" || block.type === "heading") return textOf(block.content);
  if (block.type !== "table") return undefined;
  const cells = [...block.head, ...block.rows].flatMap((row) => row.cells);
  return cells.map((cell) => (Array.isArray(cell) ? textOf(cell) : "")).join("\n");
}
