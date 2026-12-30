import type { Report } from "../problem.ts";
import { cellSource } from "../source.ts";
import type { Cell, Row, Table } from "../tree.ts";

/** What a place holds that joins a cell, and which cell that is (section 3.5, Joined cells). */
const MARKS = { "<": "before", "^": "above" } as const;

/** A cell of its own, with the places of the table that it takes. */
interface Joined {
  line: number;
  row: number;
  column: number;
  lastRow: number;
  lastColumn: number;
  places: number;
}

/**
 * Puts `{ join }` in the places of a table that join another cell, and
 * reports the places that have nothing to join and the cells whose places
 * make no rectangle (section 3.5, Joined cells).
 *
 * A place with nothing to join stays the text that it is, so that every
 * `{ join }` in the tree leads to a cell. A cell whose places make no
 * rectangle has one error, on the row in which it starts.
 */
export function joinCells(table: Table, report: Report): void {
  // No cell goes on from the header rows to the rows below them.
  joinCellsOf(table.head, "the first header row", report);
  joinCellsOf(table.rows, "the first row below the delimiter row", report);
}

function joinCellsOf(rows: readonly Row[], first: string, report: Report): void {
  const joined = new Set<Joined>();
  let above: Joined[] = [];
  for (const [index, row] of rows.entries()) {
    const places: Joined[] = [];
    for (const [column, cell] of row.cells.entries()) {
      const join = joinIn(cell);
      const target = join && (join === "before" ? places[column - 1] : above[column]);
      if (join && target) {
        row.cells[column] = { join };
        target.places += 1;
        target.lastRow = index;
        target.lastColumn = Math.max(target.lastColumn, column);
        joined.add(target);
      } else if (join) {
        report(row.line, "bad-table", nothingToJoin(join, column, first));
      }
      places.push(target ?? cellOfItsOwn(row.line, index, column));
    }
    above = places;
  }
  for (const cell of joined) {
    if (!isRectangle(cell)) report(cell.line, "bad-table", noRectangle(cell));
  }
}

/**
 * The cell that a place says it joins, if it holds `<` or `^` and nothing else.
 * It is taken as it is written: `&lt;` is text, as `\<` is.
 * The specification does not say this yet.
 */
function joinIn(cell: Cell): "before" | "above" | undefined {
  const text = writtenIn(cell);
  return text === "<" || text === "^" ? MARKS[text] : undefined;
}

function writtenIn(cell: Cell): string {
  return cellSource.get(cell) ?? "";
}

/**
 * How the cell is written that starts in this place, or nothing if the place
 * joins another cell. A `<` or a `^` with nothing to join has its error for
 * that, and is no wrong number or date as well.
 */
export function ownText(cell: Cell): string | undefined {
  return Array.isArray(cell) && joinIn(cell) === undefined ? writtenIn(cell) : undefined;
}

/** Whether the row does not have the cell, which is an error of the row. */
export function isLacking(cell: Cell): boolean {
  return Array.isArray(cell) && !cellSource.has(cell);
}

function cellOfItsOwn(line: number, row: number, column: number): Joined {
  return { line, row, column, lastRow: row, lastColumn: column, places: 1 };
}

/** Every place of a cell is below it or after it, so that its rectangle starts with it. */
function isRectangle(cell: Joined): boolean {
  const rows = cell.lastRow - cell.row + 1;
  const columns = cell.lastColumn - cell.column + 1;
  return cell.places === rows * columns;
}

function nothingToJoin(join: "before" | "above", column: number, first: string): string {
  return join === "before"
    ? "A `<` joins the cell before it, and the first cell of a row has none. Write `\\<` for the character itself."
    : `A \`^\` joins the cell above it, and cell ${column + 1} is in ${first}, where there is none to join. Write \`\\^\` for the character itself.`;
}

function noRectangle(cell: Joined): string {
  return `The places that join cell ${cell.column + 1} of this row, each with \`<\` or \`^\`, make no rectangle with it.`;
}
