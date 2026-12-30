import { isDigits } from "../digits.ts";
import { isDate } from "../file/date.ts";
import { quoted } from "../quoted.ts";
import type { Report } from "../problem.ts";
import type { Row } from "../tree.ts";
import { isLacking, ownText } from "./joins.ts";

/** Section 3.5: how many digits a number has at most, before its point and after it. */
const MAXIMAL_DIGITS = 18;

/** What a place in a column of numbers holds. */
export type NumberCell =
  /** The number, as a whole number of units of its last decimal: 4.50 is 450. */
  | bigint
  | "empty"
  /** The place joins another cell. */
  | "joined"
  /** What it holds is no number, which is an error of the cell, or the row lacks the cell. */
  | "unreadable";

/**
 * The cells of a column of numbers in the rows below the delimiter row. A
 * cell with something else in it is reported (section 3.5, Number).
 */
export function readNumbers(
  rows: readonly Row[],
  column: number,
  decimals: number,
  report: Report,
): NumberCell[] {
  return rows.map((row) => {
    const cell = row.cells[column];
    if (cell && isLacking(cell)) return "unreadable";
    const text = textIn(row, column);
    if (text === undefined) return "joined";
    if (text === "") return "empty";
    const units = readUnits(text, decimals);
    if (units === undefined) report(row.line, "bad-cell", noNumber(text, column, decimals));
    return units ?? "unreadable";
  });
}

/** Reports the cells of a column of dates that hold something else (section 3.5, Date). */
export function checkDates(rows: readonly Row[], column: number, report: Report): void {
  for (const row of rows) {
    const text = textIn(row, column) ?? "";
    if (text !== "" && !isDate(text)) {
      report(
        row.line,
        "bad-cell",
        `Cell ${column + 1} holds ${quoted(text)}, and a date is written like \`2026-10-05\` or \`2026-10-05T14:30:00Z\`.`,
      );
    }
  }
}

/** How the cell is written, or nothing if the place joins another cell. */
function textIn(row: Row, column: number): string | undefined {
  const cell = row.cells[column];
  return cell && ownText(cell);
}

/** The number in units of its last decimal, if it is written in the only way that is allowed. */
function readUnits(text: string, decimals: number): bigint | undefined {
  const isNegative = text.startsWith("-");
  const digits = digitsOf(isNegative ? text.slice(1) : text, decimals);
  if (digits === undefined || digits.length > MAXIMAL_DIGITS) return undefined;
  const units = BigInt(digits);
  if (!isNegative) return units;
  return units === 0n ? undefined : -units;
}

/** The digits of a number without a sign, if it has a digit before the point and no zero too many. */
function digitsOf(text: string, decimals: number): string | undefined {
  const point = decimals === 0 ? text.length : text.length - decimals - 1;
  if (point < 1 || (decimals > 0 && text.charAt(point) !== ".")) return undefined;
  if (point > 1 && text.startsWith("0")) return undefined;
  const digits = text.slice(0, point) + text.slice(point + 1);
  return isDigits(digits) ? digits : undefined;
}

function noNumber(text: string, column: number, decimals: number): string {
  const found = `Cell ${column + 1} holds ${quoted(text)}`;
  if (text.startsWith("-") && readUnits(text.slice(1), decimals) === 0n) {
    return `${found}, and zero is written without a \`-\`.`;
  }
  const example = writtenNumber(1238n * 10n ** BigInt(decimals), decimals);
  const places =
    decimals === 0 ? "no decimals" : decimals === 1 ? "1 decimal" : `${decimals} decimals`;
  return `${found}, and a number in this column is written like \`${example}\`, with ${places}, no separators and at most ${MAXIMAL_DIGITS} digits.`;
}

/** Whether a number of so many units of its last decimal has more digits than a cell can hold. */
export function hasTooManyDigits(units: bigint): boolean {
  const limit = 10n ** BigInt(MAXIMAL_DIGITS);
  return units >= limit || units <= -limit;
}

/** The number of so many units of its last decimal, as a cell holds it. */
export function writtenNumber(units: bigint, decimals: number): string {
  const sign = units < 0n ? "-" : "";
  const digits = `${units < 0n ? -units : units}`.padStart(decimals + 1, "0");
  const point = digits.length - decimals;
  return sign + digits.slice(0, point) + (decimals === 0 ? "" : `.${digits.slice(point)}`);
}
