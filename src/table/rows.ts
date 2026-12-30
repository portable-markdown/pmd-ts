import type { Report } from "../problem.ts";
import type { Row } from "../tree.ts";
import { readNames, type Names } from "./names.ts";

/** Reports the header rows that have a name or a formula (section 3.5, Formulas). */
export function checkHeaderRows(rows: readonly Row[], report: Report): void {
  for (const { line, attrs = {} } of rows) {
    if (attrs.name !== undefined || attrs.is !== undefined || attrs.for !== undefined) {
      report(line, "bad-table", "A header row has no `name`, no `is` and no `for`.");
    }
  }
}

/**
 * The names of the rows below the delimiter row. Section 3.5, Formulas, says
 * how a name is written, and that no other row has it and no column. A row
 * may have one without a formula.
 * The specification does not say this yet.
 */
export function readRowNames(rows: readonly Row[], columnNames: Names, report: Report): Names {
  const named = rows.map(({ line, attrs }) => ({ line, name: attrs?.name }));
  const wrong = (line: number, message: string): void => report(line, "bad-table", message);
  return readNames(named, "row", wrong, columnNames);
}
