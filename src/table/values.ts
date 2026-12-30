import { quoted } from "../quoted.ts";
import { roundedUnits } from "../fraction.ts";
import {
  inUnits,
  valueOf,
  type Above,
  type CellName,
  type Formula,
  type Value,
} from "../formula.ts";
import type { Report } from "../problem.ts";
import { hasTooManyDigits, writtenNumber } from "./cells.ts";
import { namesIn, type Grid, type Owner } from "./grid.ts";
import type { Names } from "./names.ts";

/** A cell that a formula is about. */
export interface Subject {
  row: number;
  column: number;
  /** Whose formula it is that is about the cell. */
  owner: Owner;
  /** The first row of `above`, which goes on to the row before the cell. */
  aboveFrom: number;
}

/**
 * Reports a cell that does not hold what its formula gives (section 3.5): the
 * value rounded to the decimals of the column, or nothing if there is no value.
 *
 * A cell that holds no number has an error for that and none for its value,
 * and no formula that reads it has an error for what it gives. The same holds
 * for a cell that its row lacks. A number that is too large is an error of the
 * formula, whatever the cell holds.
 */
export function checkValue(formula: Formula, subject: Subject, grid: Grid, report: Report): void {
  const numbers = grid.numbers.get(subject.column);
  const held = numbers?.cells[subject.row];
  const line = grid.rows[subject.row]?.line;
  if (numbers === undefined || held === undefined || line === undefined) return;
  // No formula is about a place that joins another cell.
  if (held === "joined") return;

  const given = givenBy(formula, subject, numbers.decimals, grid);
  if (given === "too-large") {
    report(line, "bad-formula", tooLarge(formula, subject));
  } else if (held !== "unreadable" && given !== "unknown" && given !== held) {
    report(line, "wrong-value", wrongValue(formula, subject, held, given, numbers.decimals));
  }
}

/**
 * What the cell has to hold, as a whole number of units of the last decimal of
 * its column. It has no more digits than a number in a cell (section 3.5).
 */
function givenBy(
  formula: Formula,
  subject: Subject,
  decimals: number,
  grid: Grid,
): bigint | "empty" | "too-large" | "unknown" {
  const value = valueOf(formula, {
    cell: (cell) => valueIn(cell, subject, grid),
    above: () => cellsAbove(subject, grid),
  });
  if (value === "none") return "empty";
  if (typeof value === "string") return value;
  const units = roundedUnits(value, decimals);
  return hasTooManyDigits(units) ? "too-large" : units;
}

function valueIn(cell: CellName, subject: Subject, grid: Grid): Value {
  const names = namesIn(cell, subject.owner);
  const column = placeOf(names.column, grid.columnNames, subject.column);
  const row = placeOf(names.row, grid.rowNames, subject.row);
  if (column === undefined || row === undefined) return "unknown";
  const numbers = grid.numbers.get(column);
  const held = numbers?.cells[row];
  if (numbers === undefined || held === undefined || held === "unreadable") return "unknown";
  return typeof held === "bigint" ? inUnits(held, numbers.decimals) : "none";
}

/**
 * The place of a column or a row by its name, or without a name that of the
 * cell that is checked. A name that is not there has an error elsewhere.
 */
function placeOf(name: string | undefined, names: Names, own: number): number | undefined {
  return name === undefined ? own : names.places.get(name);
}

function cellsAbove({ column, row, aboveFrom }: Subject, grid: Grid): Above | "unknown" {
  const numbers = grid.numbers.get(column);
  const cells = numbers?.cells.slice(aboveFrom, row);
  if (numbers === undefined || cells === undefined || cells.includes("unreadable")) {
    return "unknown";
  }
  return { units: cells.filter((cell) => typeof cell === "bigint"), decimals: numbers.decimals };
}

function tooLarge({ text }: Formula, { column }: Subject): string {
  return `The formula ${quoted(text)} of cell ${column + 1} meets a number that is too large: a numerator, a denominator or a result with more than 18 digits.`;
}

function wrongValue(
  { text }: Formula,
  { column }: Subject,
  held: bigint | "empty",
  given: bigint | "empty",
  decimals: number,
): string {
  const holds = held === "empty" ? "is empty" : `holds \`${writtenNumber(held, decimals)}\``;
  const gives =
    given === "empty"
      ? "has no value here, so that the cell has to be empty"
      : `gives \`${writtenNumber(given, decimals)}\``;
  return `Cell ${column + 1} ${holds}, and its formula ${quoted(text)} ${gives}.`;
}
