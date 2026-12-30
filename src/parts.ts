import { lineOf } from "./source.ts";
import type { Attributes, Block, Directive, Inline, InlineDirective, Row } from "./tree.ts";

/** What is read of the body, or of the comments section, which has the same syntax (section 2.4). */
export interface Content {
  blocks: Block[];
  parts: Parts;
  /** The line of the file that is line 1 of the section. */
  firstLine: number;
  /** The lines that are badly written directives. They have an error, and are text in the blocks. */
  badDirectives: ReadonlySet<number>;
}

/** A part of a document, and the line of the file it is on. */
export interface Placed<Part> {
  part: Part;
  line: number;
}

/** What the checks of section 4 look at in a tree, in the order of the text. */
export interface Parts {
  /** Every block, each before the blocks in it. */
  blocks: Block[];
  /** All that can have an id and a language. */
  elements: Placed<Attributes>[];
  /** Every link and every image. */
  links: Placed<Extract<Inline, { type: "link" | "image" }>>[];
  directives: Placed<InlineDirective>[];
}

/** Gathers the parts of a body or of a comments section. */
export function partsOf(blocks: readonly Block[]): Parts {
  const parts: Parts = { blocks: allBlocks(blocks), elements: [], links: [], directives: [] };
  const columns = columnLinesIn(parts.blocks);
  for (const block of parts.blocks) {
    if (block.type === "heading") {
      parts.elements.push({ part: block, line: block.line });
      addInlines(block.content, block.line, parts);
    } else if (block.type === "paragraph") {
      addInlines(block.content, block.line, parts);
    } else if (block.type === "directive") {
      if (!columns.has(block)) parts.elements.push({ part: block, line: block.line });
    } else if (block.type === "table") {
      for (const row of [...block.head, ...block.rows]) addRow(row, parts);
    }
  }
  return parts;
}

/**
 * The `column` lines of every `table` directive. They have no id and no
 * language (section 3.5). One that has is `bad-column`, and there is no second
 * error for what its id or its language is.
 */
function columnLinesIn(blocks: readonly Block[]): Set<Block> {
  const isNamed = (block: Block, name: string): block is Directive =>
    block.type === "directive" && block.name === name;
  const tables = blocks.filter((block) => isNamed(block, "table"));
  return new Set(
    tables.flatMap(({ children }) => children.filter((child) => isNamed(child, "column"))),
  );
}

function addRow(row: Row, parts: Parts): void {
  parts.elements.push({ part: row, line: row.line });
  for (const cell of row.cells) {
    if (Array.isArray(cell)) addInlines(cell, row.line, parts);
  }
}

/**
 * Adds the links, the images and the inline directives in a text. An error in
 * one is on the line on which it starts. If nobody has put that line down, it
 * is `line`, which is that of the block or the row.
 *
 * The alternative text of an image is only text, so the rules of section 4 do
 * not hold for a link, an id or a field that is written in it.
 * The specification does not say this yet.
 */
function addInlines(content: readonly Inline[], line: number, parts: Parts): void {
  for (const inline of content) {
    const start = lineOf.get(inline) ?? line;
    if (inline.type === "link" || inline.type === "image") {
      parts.links.push({ part: inline, line: start });
    } else if (inline.type === "directive") {
      parts.elements.push({ part: inline, line: start });
      parts.directives.push({ part: inline, line: start });
    }
    if ("content" in inline) addInlines(inline.content, line, parts);
  }
}

/**
 * Every block of a tree in the order of the text, each before the blocks in
 * it. It keeps its own list of what is left to visit, so that no nesting is
 * too deep for it.
 */
export function allBlocks(blocks: readonly Block[]): Block[] {
  const all: Block[] = [];
  const left = blocks.toReversed();
  for (let block = left.pop(); block; block = left.pop()) {
    all.push(block);
    for (const inner of blocksIn(block).toReversed()) left.push(inner);
  }
  return all;
}

/** The blocks that a block holds, without those that they hold. */
function blocksIn(block: Block): Block[] {
  if (block.type === "quote" || block.type === "directive") return block.children;
  if (block.type === "list") return block.items.flat();
  return [];
}
