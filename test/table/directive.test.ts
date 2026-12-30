import { describe, expect, test } from "bun:test";
import { checkTableOutsideDirective } from "../../src/table.ts";
import type { Block, Directive } from "../../src/tree.ts";
import {
  columnLine,
  directiveOf,
  errorsIn,
  paragraph,
  problemsOf,
  type RowText,
  tableOf,
} from "./build.ts";

/** The errors in a `table` directive on line 1 that holds these blocks. */
function errorsInDirective(...children: Block[]): string[] {
  const directive: Directive = { type: "directive", name: "table", line: 1, children };
  return problemsOf(directive).map(({ line, code }) => `${line} ${code}`);
}

const table = (line: number): Block => tableOf(["a | b"], ["1 | 2"], line);
const column = (line: number): Block => columnLine({}, line);

describe("what a `table` directive holds", () => {
  test("is a table, with or without a line for each column and a caption", () => {
    expect(errorsInDirective(table(2))).toEqual([]);
    expect(errorsInDirective(column(2), column(3), table(5))).toEqual([]);
    expect(errorsInDirective(table(2), paragraph("Caption", 6))).toEqual([]);
    expect(errorsInDirective(paragraph("Caption", 2), table(4))).toEqual([]);
    expect(errorsInDirective(column(2), column(3), paragraph("Caption", 4), table(6))).toEqual([]);
  });

  test("is exactly one table", () => {
    expect(errorsInDirective()).toEqual(["1 bad-table"]);
    expect(errorsInDirective(paragraph("Caption", 2))).toEqual(["1 bad-table"]);
    expect(errorsInDirective(column(2), column(3))).toEqual(["1 bad-table"]);
    expect(errorsInDirective(table(2), table(6))).toEqual(["6 bad-table"]);
  });

  test("is one caption at most, also when one is before the table and one after it", () => {
    expect(errorsInDirective(paragraph("One", 2), table(4), paragraph("Another", 8))).toEqual([
      "8 bad-table",
    ]);
    expect(errorsInDirective(table(2), paragraph("One", 6), paragraph("Another", 8))).toEqual([
      "8 bad-table",
    ]);
  });

  test("starts with its `column` lines, and one in another place is an error of the line", () => {
    expect(errorsInDirective(column(2), table(3), column(7))).toEqual(["7 bad-column"]);
    expect(errorsInDirective(paragraph("Caption", 2), column(3), column(4), table(5))).toEqual([
      "3 bad-column",
      "4 bad-column",
    ]);
  });

  test("is nothing else", () => {
    const others: Block[] = [
      { type: "rule", line: 6 },
      { type: "code", line: 6, info: "", text: "" },
      { type: "quote", line: 6, children: [table(6)] },
      { type: "list", line: 6, ordered: false, items: [[]] },
      { type: "heading", line: 6, level: 1, content: [] },
      { type: "directive", line: 6, name: "note", children: [] },
      { type: "directive", line: 6, name: "table", children: [table(7)] },
      { type: "directive", line: 6, name: "columns", children: [] },
    ];
    for (const other of others) {
      expect(errorsInDirective(table(2), other), other.type).toEqual(["6 bad-table"]);
    }
  });

  test("has no other error for a line in another place that is one too many", () => {
    const another = columnLine({ name: "a", type: "money" }, 7);
    const lines = [columnLine({ name: "a", type: "date" }, 2), column(3)];
    // The table is held to the lines in their place: its first column has no dates.
    expect(errorsInDirective(...lines, table(4), another)).toEqual(["6 bad-cell", "7 bad-column"]);
    expect(errorsInDirective(column(2), table(3), column(7), column(8))).toEqual([
      "2 bad-column",
      "7 bad-column",
      "8 bad-column",
    ]);
  });

  test("is no `column` directive with something in it, which is an error of the line", () => {
    const full: Block = { ...columnLine({}, 3), children: [paragraph("Text", 4)] };
    expect(errorsInDirective(column(2), full, table(6))).toEqual(["3 bad-column"]);
  });

  test("is one `column` line for each column of the table or none, and the first has the error", () => {
    expect(errorsInDirective(column(2), table(3))).toEqual(["2 bad-column"]);
    expect(errorsInDirective(column(2), column(3), column(4), table(5))).toEqual(["2 bad-column"]);
  });
});

describe("a `table` directive without a table", () => {
  test("has one error, though the rows are read as paragraphs", () => {
    const rows = [paragraph("| a | b |", 4), paragraph("| 1 | 2 |", 6)];
    expect(errorsInDirective(column(2), column(3), ...rows)).toEqual(["1 bad-table"]);
    expect(errorsInDirective(...rows, paragraph("Caption", 8))).toEqual(["1 bad-table"]);
  });

  test("has an error for each other block in it as well", () => {
    expect(errorsInDirective(paragraph("| a |", 2), { type: "rule", line: 4 })).toEqual([
      "1 bad-table",
      "4 bad-table",
    ]);
  });

  test("has only the error of the block that holds the table, if one does", () => {
    const quote: Block = { type: "quote", line: 2, children: [table(2)] };
    expect(errorsInDirective(quote)).toEqual(["2 bad-table"]);
    const full: Block = { ...columnLine({}, 2), children: [column(3), table(5)] };
    expect(errorsInDirective(full)).toEqual(["2 bad-column"]);
  });
});

test("with a `column` line too few, no cell is held to a type that may not be its own", () => {
  const errors = errorsIn({
    columns: [{ name: "qty", type: "number" }, { type: "date" }, { type: "number", is: "qty" }],
    rows: ["Paper | 12 | 2026-10-05 | 12", ["Total | | | 12", { for: "qty", is: "sum(above)" }]],
  });
  expect(errors).toEqual(["2 bad-column"]);
});

test("with a `column` line too few, a name that nobody has may be that of the missing one", () => {
  const columns = [
    { name: "qty", type: "number" },
    { type: "number", is: "qty * price" },
  ];
  const row: RowText = ["3 | 6 | 2", { for: "price", is: "1" }];
  expect(errorsIn({ columns, rows: ["1 | 2 | 2", row] })).toEqual(["2 bad-column"]);
  // With a line too many none is missing, and there are two faults.
  expect(errorsIn({ columns, rows: ["1"] })).toEqual(["2 bad-column", "3 bad-formula"]);
});

describe("the `header-columns`", () => {
  const errorsWith = (count: string): string[] =>
    errorsIn({ attrs: { "header-columns": count }, rows: ["1 | 2 | 3"] });

  test("are a whole number from 0 to the number of columns", () => {
    for (const count of ["0", "1", "3"]) expect(errorsWith(count), count).toEqual([]);
    for (const count of ["4", "-1", "1.5", "one", "", " 1", "+1", "01", "9".repeat(400)]) {
      expect(errorsWith(count), count).toEqual(["1 bad-table"]);
    }
  });

  test("may end inside a cell that takes several columns", () => {
    expect(errorsIn({ attrs: { "header-columns": "1" }, rows: ["Total | < | 3"] })).toEqual([]);
  });
});

test("the directive may have other attributes, an id and classes", () => {
  const directive = directiveOf({ attrs: { lang: "fr", note: "x" }, rows: ["1"] });
  expect(problemsOf({ ...directive, id: "lines", classes: ["wide"] })).toEqual([]);
});

describe("a table with no directive around it", () => {
  const errorsOutside = (...rows: Parameters<typeof tableOf>[1]): string[] => {
    const errors: string[] = [];
    const [head = "", ...others] = rows;
    checkTableOutsideDirective(tableOf([head], others, 1), (line, code) =>
      errors.push(`${line} ${code}`),
    );
    return errors;
  };

  test("holds the text of a `<` and a `^`", () => {
    const plain = tableOf(["< | ^"], ["^ | <"], 1);
    const before = JSON.stringify(plain);
    checkTableOutsideDirective(plain, () => expect("an error").toBe("none"));
    expect(JSON.stringify(plain)).toBe(before);
  });

  test("has no row with a formula", () => {
    expect(errorsOutside("a", ["1", { for: "a", is: "1" }])).toEqual(["3 bad-formula"]);
    expect(errorsOutside("a", ["1", { is: "1" }], ["1", { for: "a" }])).toEqual([
      "3 bad-formula",
      "4 bad-formula",
    ]);
  });

  test("has no header row with a formula, which is the same error", () => {
    expect(errorsOutside(["a", { for: "a", is: "1" }], "1")).toEqual(["1 bad-formula"]);
    expect(errorsOutside(["a", { is: "1" }], "1")).toEqual(["1 bad-formula"]);
    expect(errorsOutside(["a", { for: "a" }], "1")).toEqual(["1 bad-formula"]);
  });

  test("gives the name of a row no meaning, and none of its other attributes", () => {
    expect(errorsOutside(["a", { name: "A" }], ["1", { name: "A" }], ["2", { name: "" }])).toEqual(
      [],
    );
    expect(errorsOutside(["a", { lang: "fr" }], ["1", { lang: "de" }])).toEqual([]);
  });
});
