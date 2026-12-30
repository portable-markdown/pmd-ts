import { isWholeNumber } from "./digits.ts";
import { allBlocks } from "./parts.ts";
import { quoted } from "./quoted.ts";
import type { Report } from "./problem.ts";
import { checkDates, readNumbers } from "./table/cells.ts";
import { readColumnNames, readColumns, type Column } from "./table/columns.ts";
import { checkFormulas, NO_PLACE_FOR_A_FORMULA } from "./table/formulas.ts";
import type { Numbers } from "./table/grid.ts";
import { joinCells } from "./table/joins.ts";
import { checkHeaderRows, readRowNames } from "./table/rows.ts";
import type { Block, Directive, Table } from "./tree.ts";

/**
 * Reads every table of a body or of a comments section: those of the `table`
 * directives by section 3.5 of the specification, and those that stand in no
 * such directive as tables without formulas.
 *
 * A `column` line that is not directly in a `table` directive is a directive
 * like any other, and so is an inline directive with one of the two names.
 * The specification does not say this yet.
 */
export function readTables(blocks: readonly Block[], report: Report): void {
  const inDirectives = new Set<Block>();
  for (const block of allBlocks(blocks)) {
    if (block.type === "directive" && block.name === "table") {
      readTableDirective(block, report);
      for (const inner of allBlocks(block.children)) inDirectives.add(inner);
    } else if (block.type === "table" && !inDirectives.has(block)) {
      checkTableOutsideDirective(block, report);
    }
  }
}

/**
 * Checks a `table` directive by section 3.5 of the specification, and puts
 * `{ join }` in the places of its table that join another cell.
 */
export function readTableDirective(directive: Directive, report: Report): void {
  const { lines, table } = readParts(directive, report);
  const columns = readColumns(lines, report);
  const columnNames = readColumnNames(columns, table?.align.length ?? 0, report);
  if (!table) return;
  checkHeaderColumns(directive, table, report);
  joinCells(table, report);
  checkHeaderRows(table.head, report);
  const { rows } = table;
  const rowNames = readRowNames(rows, columnNames, report);
  const ofTable = columnsOfTable(columns, table, report);
  const numbers = readCells(table, ofTable, report);
  checkFormulas({ rows, columns: ofTable, numbers, columnNames, rowNames }, report);
}

/**
 * Checks a table that is in no `table` directive. No row of it has a formula
 * (section 3.5, Formulas), and that is the error on a header row too. A `name`
 * is an attribute like any other there.
 * The specification does not say this yet.
 */
export function checkTableOutsideDirective({ head, rows }: Table, report: Report): void {
  for (const { line, attrs = {} } of [...head, ...rows]) {
    if (attrs.is !== undefined || attrs.for !== undefined) {
      report(line, "bad-formula", NO_PLACE_FOR_A_FORMULA);
    }
  }
}

/**
 * The `column` lines and the table of a `table` directive. What else it holds
 * is reported.
 *
 * What is wrong with a `column` line is `bad-column` on that line, also where
 * it stands and what it holds. A container directive with nothing in it is as
 * good as a leaf directive.
 * The specification does not say this yet.
 */
function readParts(
  directive: Directive,
  report: Report,
): { lines: Directive[]; table: Table | undefined } {
  const inPlace: Directive[] = [];
  const outOfPlace: Directive[] = [];
  const others: Block[] = [];
  let table: Table | undefined;
  let hasCaption = false;
  for (const block of directive.children) {
    if (block.type === "directive" && block.name === "column") {
      const isInPlace = !table && !hasCaption;
      if (!isInPlace) report(block.line, "bad-column", COLUMNS_COME_FIRST);
      if (block.children.length > 0) report(block.line, "bad-column", A_COLUMN_HOLDS_NOTHING);
      (isInPlace ? inPlace : outOfPlace).push(block);
    } else if (block.type === "table" && !table) {
      table = block;
    } else if (block.type === "paragraph" && !hasCaption) {
      hasCaption = true;
    } else {
      others.push(block);
    }
  }
  reportOthers(directive, others, table, report);
  // With a line for each column in its place, one in another place is no line of a column.
  const isEnough = inPlace.length === table?.align.length;
  return { lines: isEnough ? inPlace : [...inPlace, ...outOfPlace], table };
}

/**
 * Reports what a `table` directive holds that it should not, and the table if
 * it is missing. The one can be the reason of the other, and is one error
 * then: a paragraph may be the rows of a table that cannot be read as one, and
 * the table may be in another block, which is reported.
 */
function reportOthers(
  directive: Directive,
  others: readonly Block[],
  table: Table | undefined,
  report: Report,
): void {
  for (const block of others) {
    if (table || block.type !== "paragraph") report(block.line, "bad-table", WHAT_A_TABLE_HOLDS);
  }
  if (table || allBlocks(directive.children).some(({ type }) => type === "table")) return;
  report(
    directive.line,
    "bad-table",
    "A `table` directive holds one table, and this one has none.",
  );
}

const WHAT_A_TABLE_HOLDS =
  "A `table` directive holds its `column` lines, one table and one paragraph for the caption, and nothing else.";
const COLUMNS_COME_FIRST = "The `column` lines come first in a `table` directive, before all else.";
const A_COLUMN_HOLDS_NOTHING =
  "A `column` line is written `:: column {name=item}` and holds nothing.";

/**
 * Section 3.5 says which numbers the `header-columns` can be. Anything else is
 * `bad-table`.
 * The specification does not say this yet.
 */
function checkHeaderColumns(directive: Directive, table: Table, report: Report): void {
  const count = directive.attrs?.["header-columns"] ?? "0";
  if (isWholeNumber(count) && Number(count) <= table.align.length) return;
  report(
    directive.line,
    "bad-table",
    `The \`header-columns\` of this table are a whole number from 0 to ${table.align.length}, and not ${quoted(count)}.`,
  );
}

/**
 * The columns of the table by its `column` lines. With a line too many or too
 * few, nobody can say which line is that of which column. That is one error,
 * `bad-column`, on the first of them.
 * The specification does not say this yet.
 */
function columnsOfTable(columns: Column[], table: Table, report: Report): Column[] {
  const [first] = columns;
  if (first === undefined || columns.length === table.align.length) return columns;
  report(
    first.line,
    "bad-column",
    `The number of \`column\` lines is ${columns.length} and that of the columns is ${table.align.length}, and there is one line for each column or none at all.`,
  );
  return columns.map((column) => ({ ...column, holds: { type: "unknown" } }));
}

/** Checks the cells of the typed columns, and gives those of the columns of numbers. */
function readCells(
  { rows }: Table,
  columns: readonly Column[],
  report: Report,
): Map<number, Numbers> {
  const numbers = new Map<number, Numbers>();
  for (const [index, { holds }] of columns.entries()) {
    if (holds.type === "date") checkDates(rows, index, report);
    if (holds.type !== "number") continue;
    const { decimals } = holds;
    numbers.set(index, { decimals, cells: readNumbers(rows, index, decimals, report) });
  }
  return numbers;
}
