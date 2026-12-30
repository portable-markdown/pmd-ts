import { readBody } from "../../src/body.ts";
import type { Attributes, Block, Cell, Inline, Row, Table } from "../../src/tree.ts";

// Short ways to read a body and to write the tree that it should give.

/** The blocks of a body of these lines, whose first line is line 1. */
export function blocksOf(...lines: string[]): Block[] {
  return readBody(lines.join("\n") + "\n", 1, () => {});
}

/** The errors in a body of these lines, each as its line and its code. */
export function problemsOf(...lines: string[]): string[] {
  const problems: string[] = [];
  readBody(lines.join("\n") + "\n", 1, (line, code) => problems.push(`${line} ${code}`));
  return problems;
}

/** The inlines of the one paragraph that these lines are. */
export function inlinesOf(...lines: string[]): Inline[] {
  const [block, ...others] = blocksOf(...lines);
  if (block?.type !== "paragraph" || others.length > 0) throw new Error("no single paragraph");
  return block.content;
}

/** The table that starts a body of these lines. */
export function tableOf(...lines: string[]): Table {
  const [block] = blocksOf(...lines);
  if (block?.type !== "table") throw new Error("no table");
  return block;
}

/** An inline. A string is text. */
export type Written = string | Inline;

export function inlines(...content: Written[]): Inline[] {
  return content.map((part) => (typeof part === "string" ? { type: "text", text: part } : part));
}

export const soft: Inline = { type: "softbreak" };
export const hard: Inline = { type: "hardbreak" };

export function emph(...content: Written[]): Inline {
  return { type: "emph", content: inlines(...content) };
}

export function strong(...content: Written[]): Inline {
  return { type: "strong", content: inlines(...content) };
}

export function strike(...content: Written[]): Inline {
  return { type: "strike", content: inlines(...content) };
}

export function codeSpan(text: string): Inline {
  return { type: "code", text };
}

export function html(text: string): Inline {
  return { type: "html", text };
}

export function link(target: string, ...content: Written[]): Inline {
  return { type: "link", target, content: inlines(...content) };
}

export function image(target: string, alt: string): Inline {
  return { type: "image", target, alt };
}

export function titled(inline: Inline, title: string): Inline {
  if (inline.type !== "link" && inline.type !== "image") throw new Error("it has no title");
  return { ...inline, title };
}

export function named(name: string, attributes: Attributes, ...content: Written[]): Inline {
  return { type: "directive", name, ...attributes, content: inlines(...content) };
}

export function paragraph(line: number, ...content: Written[]): Block {
  return { type: "paragraph", line, content: inlines(...content) };
}

export function heading(line: number, level: number, ...content: Written[]): Block {
  return { type: "heading", line, level, content: inlines(...content) };
}

export function codeBlock(line: number, info: string, text: string): Block {
  return { type: "code", line, info, text };
}

export function htmlBlock(line: number, text: string): Block {
  return { type: "html", line, text };
}

export function rule(line: number): Block {
  return { type: "rule", line };
}

export function quote(line: number, ...children: Block[]): Block {
  return { type: "quote", line, children };
}

export function bullets(line: number, ...items: Block[][]): Block {
  return { type: "list", line, ordered: false, items };
}

export function numbers(line: number, start: number, ...items: Block[][]): Block {
  return { type: "list", line, ordered: true, start, items };
}

export function directive(line: number, name: string, ...children: Block[]): Block {
  return { type: "directive", line, name, children };
}

/** The block with what its attribute block gives. */
export function having(block: Block, attributes: Attributes): Block {
  return { ...block, ...attributes };
}

/** What the cells of rows hold. A cell with one text is that text. */
export function cellsOf(rows: readonly Row[]): (string | Cell)[][] {
  return rows.map((row) => row.cells.map(textOrCell));
}

function textOrCell(cell: Cell): string | Cell {
  if (!Array.isArray(cell)) return cell;
  if (cell.length === 0) return "";
  const [only, ...others] = cell;
  return only?.type === "text" && others.length === 0 ? only.text : cell;
}
