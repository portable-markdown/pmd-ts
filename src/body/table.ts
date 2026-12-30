import type { Report } from "../problem.ts";
import { cellSource } from "../source.ts";
import type { Cell, Inline, Row, Table } from "../tree.ts";
import type { Unread } from "./inlines.ts";
import type { Line } from "./line.ts";
import type { HeaderRow } from "./paragraph.ts";
import { type WrittenRow, readRow } from "./rows.ts";

/**
 * How many cells the reader makes up in a body for rows that are written with
 * too few, each of which is an error. Without a limit, a table of many columns
 * and many short rows would give a tree far larger than the file. The row that
 * would need more ends the table and is text.
 * The specification does not say this yet.
 */
const mostCellsMadeUp = 200_000;

/** Makes the rows of tables (section 3.1, Tables). */
export class TableReader {
  readonly #unread: Unread[];
  readonly #report: Report;
  #cellsMadeUp = 0;

  /** The text of the cells goes to `unread`, for the inlines to be read later. */
  constructor(unread: Unread[], report: Report) {
    this.#unread = unread;
    this.#report = report;
  }

  addHead(table: Table, rows: readonly HeaderRow[]): void {
    for (const { row, line } of rows) table.head.push(this.#makeRow(table, row, line));
  }

  checkDelimiterRow(row: WrittenRow, line: number): void {
    this.#checkPipes(row, line);
  }

  /** Adds a line to a table. Gives `false` if the table can not take it. */
  addRow(table: Table, line: Line): boolean {
    const row = readRow(line.content);
    this.#cellsMadeUp += Math.max(0, table.align.length - row.cells.length);
    if (this.#cellsMadeUp > mostCellsMadeUp) return false;
    table.rows.push(this.#makeRow(table, row, line.number));
    return true;
  }

  #makeRow(table: Table, written: WrittenRow, line: number): Row {
    const columns = table.align.length;
    // One row is one error. If it lacks a pipe, the number of its cells is most
    // often wrong for that reason.
    if (this.#checkPipes(written, line)) this.#checkCount(written.cells.length, columns, line);
    const cells: Cell[] = [];
    for (let column = 0; column < columns; column++) {
      const source = written.cells[column];
      cells.push(source === undefined ? [] : this.#makeCell(source, line));
    }
    return { line, cells, ...written.attributes };
  }

  #makeCell(source: string, line: number): Cell {
    const content: Inline[] = [];
    cellSource.set(content, source);
    if (source !== "") {
      // In a code span too, `\|` is a pipe, so it is one before the inlines are read.
      this.#unread.push({ text: source.replaceAll("\\|", "|"), line, content });
    }
    return content;
  }

  #checkPipes(row: WrittenRow, line: number): boolean {
    if (row.startsWithPipe && row.endsWithPipe) return true;
    this.#report(
      line,
      "bad-table",
      row.hasPipe
        ? "A row of a table starts with a pipe and ends with a pipe."
        : "This line is a row of the table above it: put a blank line before it if it is text, or a pipe at each end if it is a row.",
    );
    return false;
  }

  #checkCount(cells: number, columns: number, line: number): void {
    if (cells === columns) return;
    const written = `${cells} ${cells === 1 ? "cell" : "cells"}`;
    const wanted = `${columns} ${columns === 1 ? "column" : "columns"}`;
    this.#report(line, "bad-table", `The row has ${written}, and its table has ${wanted}.`);
  }
}
