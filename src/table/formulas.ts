import { quoted } from "../quoted.ts";
import { readFormula, writtenCell, type CellName, type Formula } from "../formula.ts";
import type { Report } from "../problem.ts";
import type { Row } from "../tree.ts";
import type { Column } from "./columns.ts";
import { namesIn, type Grid, type Owner } from "./grid.ts";
import { checkValue } from "./values.ts";

/** The formula of a row, and the columns that its `for` names. */
type RowFormula = { formula: Formula; columns: number[] } | "unreadable";

/** Takes a sentence about what is wrong with a formula. */
type Wrong = (message: string) => void;

/**
 * Checks the formulas of a table (section 3.5): that each can be read and
 * names cells that the table has (`bad-formula`), and that the cells hold what
 * it gives (`wrong-value`).
 *
 * What is wrong with a formula itself is reported once, on the line that has
 * it, and what is wrong with a value is reported for each cell, on its row.
 */
export function checkFormulas(grid: Grid, report: Report): void {
  const ofRows = grid.rows.map((row, index) => readRowFormula(row, index, grid, report));
  checkFormulasOfColumns(grid, ofRows, report);
  checkFormulasOfRows(grid, ofRows, report);
}

/** The formula of a column is about its cells in the rows that have no formula of their own. */
function checkFormulasOfColumns(
  grid: Grid,
  ofRows: readonly (RowFormula | undefined)[],
  report: Report,
): void {
  for (const [column, { formula, line }] of grid.columns.entries()) {
    const wrong: Wrong = (message) => report(line, "bad-formula", message);
    if (!formula || !hasItsCells(formula, "column", grid, wrong)) continue;
    // There can be as many `column` lines as rows, and none of them with a cell to check.
    if (!grid.numbers.has(column)) continue;
    for (const [row, ofRow] of ofRows.entries()) {
      if (ofRow) continue;
      checkValue(formula, { owner: "column", row, column, aboveFrom: row }, grid, report);
    }
  }
}

/** For the formula of a row, `above` starts after the nearest row above that has a formula. */
function checkFormulasOfRows(
  grid: Grid,
  ofRows: readonly (RowFormula | undefined)[],
  report: Report,
): void {
  let aboveFrom = 0;
  for (const [row, ofRow] of ofRows.entries()) {
    if (!ofRow) continue;
    if (ofRow !== "unreadable") {
      for (const column of ofRow.columns) {
        checkValue(ofRow.formula, { owner: "row", row, column, aboveFrom }, grid, report);
      }
    }
    aboveFrom = row + 1;
  }
}

/**
 * The formula in the attribute block of a row. A row with `is` or `for` has a
 * formula of its own also if there is an error in it: no formula of a column is
 * about the row then, and `above` ends at it.
 */
function readRowFormula(
  row: Row,
  index: number,
  grid: Grid,
  report: Report,
): RowFormula | undefined {
  const { is, for: targets } = row.attrs ?? {};
  if (is === undefined && targets === undefined) return undefined;
  const wrong: Wrong = (message) => report(row.line, "bad-formula", message);
  if (grid.columns.length === 0) {
    wrong(NO_PLACE_FOR_A_FORMULA);
    return "unreadable";
  }
  if (is === undefined || targets === undefined) {
    wrong("A row has `is`, a formula, and `for`, the columns it is about, or neither of the two.");
  }
  const columns = targets === undefined ? [] : readTargets(targets, index, grid, wrong);
  const formula = is === undefined ? undefined : readFormula(is);
  if (formula === undefined) return "unreadable";
  if ("problem" in formula) wrong(formula.problem);
  else if (hasItsCells(formula, "row", grid, wrong)) return { formula, columns };
  return "unreadable";
}

export const NO_PLACE_FOR_A_FORMULA =
  "A row has a formula only in a `table` directive with a `column` line for each column.";

/** The columns that the `for` of a row names. Each name in it has one error at most. */
function readTargets(targets: string, row: number, grid: Grid, wrong: Wrong): number[] {
  const times = new Map<string, number>();
  for (const name of targets.split(" ")) times.set(name, (times.get(name) ?? 0) + 1);
  if (times.delete("")) {
    wrong("The `for` of a row names one column or more, with one space between two of them.");
  }
  const columns: number[] = [];
  for (const [name, count] of times) {
    const problem = problemOfTarget(name, row, grid) ?? (count > 1 ? " more than once" : undefined);
    if (problem !== undefined) wrong(`The \`for\` of the row names ${quoted(name)}${problem}.`);
    const column = grid.columnNames.places.get(name);
    if (column !== undefined) columns.push(column);
  }
  return columns;
}

/**
 * What is wrong with a column that a `for` names, if anything is, for the end
 * of a sentence. It is a column of numbers (section 3.5, Formulas), and the
 * error is `bad-formula` if it is not. The specification does not say this yet.
 */
function problemOfTarget(name: string, row: number, grid: Grid): string | undefined {
  const column = grid.columnNames.places.get(name);
  if (column === undefined) {
    return grid.columnNames.mayBeMore ? undefined : ", and no column has that name";
  }
  if (!isOfNumbers(grid.columns[column])) return ", which is no column of numbers";
  const cell = grid.numbers.get(column)?.cells[row];
  return cell === "joined" ? ", where it has no cell of its own" : undefined;
}

/** Whether the column holds numbers, or may do so: an error in its line is reported there. */
function isOfNumbers(column: Column | undefined): boolean {
  return column?.holds.type === "number" || column?.holds.type === "unknown";
}

/** Whether the table has all that a formula names. What it does not have is reported. */
function hasItsCells(formula: Formula, owner: Owner, grid: Grid, wrong: Wrong): boolean {
  const problems = formula.cells.flatMap((cell) => problemOf(cell, owner, grid) ?? []);
  if (formula.readsAbove && owner === "column") {
    problems.push("The formula of a column has no `above`, which is for the formula of a row.");
  }
  problems.forEach(wrong);
  return problems.length === 0;
}

/**
 * What is wrong with a cell that a formula names, if anything is. A cell in a
 * column that is not of numbers is `bad-formula` like one that is not there
 * (section 3.5, Formulas).
 */
function problemOf(cell: CellName, owner: Owner, grid: Grid): string | undefined {
  const { columns, columnNames, rowNames } = grid;
  const { column, row } = namesIn(cell, owner);
  const names = `The formula names ${quoted(writtenCell(cell))}`;
  if (column !== undefined) {
    const place = columnNames.places.get(column);
    if (place === undefined && !columnNames.mayBeMore) {
      return `${names}, and no column has the name ${quoted(column)}.`;
    }
    if (place !== undefined && !isOfNumbers(columns[place])) {
      return `${names}, and ${quoted(column)} is no column of numbers.`;
    }
  }
  if (row !== undefined && !rowNames.places.has(row) && !rowNames.mayBeMore) {
    return `${names}, and no row has the name ${quoted(row)}.`;
  }
  return undefined;
}
