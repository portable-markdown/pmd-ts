// Small helpers that make a `table` directive as the reader of the body gives
// it, so that the tests of tables do not hang on that reader.

import type { Problem } from "../../src/problem.ts";
import { cellSource } from "../../src/source.ts";
import { readTableDirective } from "../../src/table.ts";
import type { Block, Cell, Directive, Paragraph, Row, Table } from "../../src/tree.ts";

type Attrs = Record<string, string>;

/** A row as it is written between its first pipe and its last, with what its block says. */
export type RowText = string | [cells: string, attrs: Attrs];

export interface TableText {
  /** The attributes of the directive. */
  attrs?: Attrs;
  /** The attributes of each `column` line. */
  columns?: Attrs[];
  head?: RowText[];
  rows: RowText[];
}

/**
 * A `table` directive on line 1, with each `column` line, each header row, the
 * delimiter row and each row below it on a line of its own after that.
 */
export function directiveOf({ attrs, columns = [], head, rows }: TableText): Directive {
  const lines: Block[] = columns.map((given, index) => columnLine(given, index + 2));
  const table = tableOf(head ?? [headFor(rows)], rows, lines.length + 2);
  return withAttrs(
    { type: "directive", name: "table", line: 1, children: [...lines, table] },
    attrs,
  );
}

/** A header row with as many cells as the first of the rows has. */
function headFor(rows: RowText[]): string {
  const [first = "a"] = rows;
  const cells = typeof first === "string" ? first : first[0];
  return cells.split("|").fill("H").join("|");
}

export function columnLine(attrs: Attrs, line: number): Directive {
  return withAttrs({ type: "directive", name: "column", line, children: [] }, attrs);
}

export function tableOf(head: RowText[], rows: RowText[], line: number): Table {
  const headRows = head.map((row, index) => rowOf(row, line + index));
  const firstRow = line + head.length + 1;
  return {
    type: "table",
    line,
    align: (headRows[0]?.cells ?? []).map(() => "none"),
    head: headRows,
    rows: rows.map((row, index) => rowOf(row, firstRow + index)),
  };
}

function rowOf(row: RowText, line: number): Row {
  const [text, attrs] = typeof row === "string" ? [row, undefined] : row;
  return withAttrs({ line, cells: text.split("|").map((cell) => cellOf(cell.trim())) }, attrs);
}

function cellOf(source: string): Cell {
  const cell: Cell = source === "" ? [] : [{ type: "text", text: source.replace("\\", "") }];
  cellSource.set(cell, source);
  return cell;
}

function withAttrs<T extends object>(part: T, attrs: Attrs | undefined): T {
  return attrs === undefined ? part : { ...part, attrs };
}

export function paragraph(text: string, line: number): Paragraph {
  return { type: "paragraph", line, content: [{ type: "text", text }] };
}

/** What is wrong with a directive. */
export function problemsOf(directive: Directive): Problem[] {
  const problems: Problem[] = [];
  readTableDirective(directive, (line, code, message) => problems.push({ line, code, message }));
  return problems.toSorted((a, b) => a.line - b.line);
}

/** The errors in a table, each as its line and its code. */
export function errorsIn(table: TableText): string[] {
  return problemsOf(directiveOf(table)).map(({ line, code }) => `${line} ${code}`);
}
