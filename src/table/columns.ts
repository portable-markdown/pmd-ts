import { isWholeNumber } from "../digits.ts";
import { notClasses } from "../file/attributes.ts";
import { quoted } from "../quoted.ts";
import { readFormula, type Formula } from "../formula.ts";
import type { Report } from "../problem.ts";
import type { Directive } from "../tree.ts";
import { readNames, type Names } from "./names.ts";

/** What a `column` line says of a column of the table (section 3.5). */
export interface Column {
  /** The line of the file it is on. */
  line: number;
  /** The name as it is written. It may be one that no column can have. */
  name: string | undefined;
  holds: Holds;
  /** The formula of its cells, if it has one that can be read. */
  formula: Formula | undefined;
}

/** What the cells of a column hold in the rows below the delimiter row. */
export type Holds =
  | { type: "text" }
  | { type: "date" }
  | { type: "number"; decimals: number }
  /**
   * An error in the `column` lines keeps it from being told. That is the one
   * error then, and nothing is said about the cells.
   */
  | { type: "unknown" };

/** Section 3.5: how many digits a number has at most after its decimal point. */
const MOST_DECIMALS = 9;

/** The attributes that are for a column of numbers only. */
const OF_NUMBERS = ["decimals", "unit", "is"];

const ATTRIBUTES = ["name", "type", ...OF_NUMBERS];

/** Takes a sentence about what is wrong with a `column` line. */
type Wrong = (message: string) => void;

/** Reads the `column` lines of a `table` directive, and reports what is wrong with each. */
export function readColumns(lines: readonly Directive[], report: Report): Column[] {
  return lines.map((directive) => {
    const { line, attrs = {} } = directive;
    const wrong: Wrong = (message) => report(line, "bad-column", message);
    checkAttributes(directive, wrong, report);
    const column: Column = {
      line,
      name: attrs.name,
      holds: readType(attrs, wrong),
      formula: undefined,
    };
    if (column.holds.type === "text" || column.holds.type === "date") {
      checkForNumbers(column, attrs, report);
    } else if (attrs.is !== undefined) {
      column.formula = readFormulaOn(line, attrs.is, report);
    }
    return column;
  });
}

/**
 * The names of the columns, each of which only one of them has (section 3.5).
 * `count` is how many columns the table has.
 */
export function readColumnNames(columns: readonly Column[], count: number, report: Report): Names {
  const wrong = (line: number, message: string): void => report(line, "bad-column", message);
  const names = readNames(columns, "column", wrong);
  const isLineMissing = columns.length > 0 && columns.length < count;
  return isLineMissing ? { ...names, mayBeMore: true } : names;
}

/**
 * Reports an id and the attributes that section 3.5 does not name. A `lang`
 * is one of them, though it has a meaning in other attribute blocks. A line may
 * have classes, so that only the value of a `class` can be wrong.
 */
function checkAttributes({ line, id, attrs = {} }: Directive, wrong: Wrong, report: Report): void {
  if (id !== undefined || attrs.id !== undefined) {
    wrong("A `column` line has no id, and it may have classes.");
  }
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "id" || ATTRIBUTES.includes(key)) continue;
    if (key === "class") {
      report(line, "bad-attribute", notClasses(value));
      continue;
    }
    wrong(
      `A \`column\` line has no attribute ${quoted(key)}, only \`name\`, \`type\`, \`decimals\`, \`unit\`, \`is\` and classes.`,
    );
  }
}

function readType(
  { type = "text", decimals = "0", unit }: Record<string, string>,
  wrong: Wrong,
): Holds {
  switch (type) {
    case "text":
    case "date":
      return { type };
    case "number":
      if (unit === "") wrong("The `unit` of a column is what its numbers measure, and not empty.");
      if (isWholeNumber(decimals) && Number(decimals) <= MOST_DECIMALS) {
        return { type, decimals: Number(decimals) };
      }
      wrong(
        `The \`decimals\` of a column are a whole number from 0 to ${MOST_DECIMALS}, and not ${quoted(decimals)}.`,
      );
      return { type: "unknown" };
    default:
      wrong(
        `The \`type\` of a column is \`text\`, \`number\` or \`date\`, and not ${quoted(type)}.`,
      );
      return { type: "unknown" };
  }
}

/**
 * Reports what is only for numbers on the line of a column that has another
 * type or none. That is one error, and it is `bad-formula` if a formula is
 * there. The type is what is most likely wrong, so that nothing is said about
 * the cells of the column, and the formula is not read.
 * The specification does not say this yet.
 */
function checkForNumbers(column: Column, attrs: Record<string, string>, report: Report): void {
  const keys = OF_NUMBERS.filter((key) => attrs[key] !== undefined);
  if (keys.length === 0) return;
  column.holds = { type: "unknown" };
  const names = keys.map((key) => `\`${key}\``);
  const last = names.pop();
  const subject = names.length > 0 ? `${names.join(", ")} and ${last} are` : `${last} is`;
  report(
    column.line,
    keys.includes("is") ? "bad-formula" : "bad-column",
    `${subject} for a column of numbers, which has \`type=number\`.`,
  );
}

function readFormulaOn(line: number, is: string, report: Report): Formula | undefined {
  const formula = readFormula(is);
  if (!("problem" in formula)) return formula;
  report(line, "bad-formula", formula.problem);
  return undefined;
}
