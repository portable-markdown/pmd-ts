import type { CellName } from "../formula.ts";
import type { Row } from "../tree.ts";
import type { NumberCell } from "./cells.ts";
import type { Column } from "./columns.ts";
import type { Names } from "./names.ts";

/** What the formulas of a table read: the rows below its delimiter row, and its columns. */
export interface Grid {
  rows: readonly Row[];
  columns: readonly Column[];
  /** The columns of numbers, by their places. */
  numbers: ReadonlyMap<number, Numbers>;
  columnNames: Names;
  rowNames: Names;
}

/** What a column of numbers holds, row by row. */
export interface Numbers {
  decimals: number;
  cells: readonly NumberCell[];
}

/** Whose formula it is, which gives the names in it their meaning: that of a column or of a row. */
export type Owner = "column" | "row";

/**
 * The names of the column and of the row in the name of a cell (section 3.5).
 * One that is missing is the column or the row of the cell that is checked.
 */
export function namesIn(cell: CellName, owner: Owner): { column?: string; row?: string } {
  if (cell.row !== undefined) return { column: cell.name, row: cell.row };
  return owner === "column" ? { column: cell.name } : { row: cell.name };
}
