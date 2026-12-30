import { describe, expect, test } from "bun:test";
import type { Table } from "../../src/tree.ts";
import { directiveOf, errorsIn, problemsOf, type RowText } from "./build.ts";

/** The table that is left after its cells are joined, as rows of `<`, `^` and texts. */
function joined(head: RowText[], ...rows: RowText[]): string[] {
  const directive = directiveOf({ head, rows });
  expect(problemsOf(directive)).toEqual([]);
  const table = directive.children.at(-1) as Table;
  return [...table.head, ...table.rows].map(({ cells }) =>
    cells
      .map((cell) => {
        if (!Array.isArray(cell)) return cell.join;
        return cell.map((inline) => (inline.type === "text" ? inline.text : inline.type)).join("");
      })
      .join("|"),
  );
}

/** The errors in the rows below one header row, which are on the lines from 4 on. */
function errorsInRows(...rows: RowText[]): string[] {
  return errorsIn({ rows });
}

describe("a place that joins a cell", () => {
  test("holds only `<` or only `^`", () => {
    expect(joined(["a | b"], "1 | <", "2 | 3", "^ | 4")).toEqual([
      "a|b",
      "1|before",
      "2|3",
      "above|4",
    ]);
  });

  test("is in the header rows too, as in the example of section 3.5", () => {
    const table = joined(
      ["Region | 2025 | < | 2026 | <", "^ | Net | VAT | Net | VAT"],
      "North | 120 | 26 | 140 | 31",
      "South | 80 | 18 | no figures | <",
    );
    expect(table).toEqual([
      "Region|2025|before|2026|before",
      "above|Net|VAT|Net|VAT",
      "North|120|26|140|31",
      "South|80|18|no figures|before",
    ]);
  });

  test("holds nothing beside the mark", () => {
    expect(joined(["a | b"], "1 | <<", "< a | ^^", "a ^ | < <")).toEqual([
      "a|b",
      "1|<<",
      "< a|^^",
      "a ^|< <",
    ]);
  });

  test("is not one that is written with an escape, which shows the character", () => {
    expect(joined(["\\< | \\^"], "\\^ | \\<")).toEqual(["<|^", "^|<"]);
  });
});

describe("a cell that takes several places", () => {
  test("goes on over a chain of places", () => {
    expect(joined(["a | b | c | d"], "1 | < | < | <")).toEqual([
      "a|b|c|d",
      "1|before|before|before",
    ]);
    expect(errorsInRows("1 | 2", "^ | 3", "^ | 4", "^ | 5")).toEqual([]);
  });

  test("can be two columns wide and two rows tall, in two ways of writing", () => {
    expect(errorsInRows("1 | < | 2", "^ | < | 3")).toEqual([]);
    expect(errorsInRows("1 | < | 2", "^ | ^ | 3")).toEqual([]);
  });

  test("is a rectangle, also where a chain leads round a corner", () => {
    expect(errorsInRows("1 | < | <", "^ | ^ | <", "^ | < | ^")).toEqual([]);
  });

  test("is not narrower or wider in a row below its first", () => {
    expect(errorsInRows("1 | < | 2", "^ | 3 | 4")).toEqual(["4 bad-table"]);
    expect(errorsInRows("1 | 2 | 3", "^ | < | 4")).toEqual(["4 bad-table"]);
    expect(errorsInRows("1 | < | 2", "3 | ^ | 4")).toEqual(["4 bad-table"]);
    expect(errorsInRows("1 | < | 2", "^ | < | <")).toEqual(["4 bad-table"]);
    expect(errorsInRows("1 | < | 2", "^ | ^ | 3", "4 | ^ | 5")).toEqual(["4 bad-table"]);
  });

  test("is reported at the row it starts in, once for each cell", () => {
    expect(errorsInRows("0 | 0 | 0 | 0", "1 | < | 2 | <", "^ | 3 | ^ | 4")).toEqual([
      "5 bad-table",
      "5 bad-table",
    ]);
  });

  test("can stand next to another that does", () => {
    expect(errorsInRows("1 | 2 | <", "^ | 3 | 4", "5 | < | ^")).toEqual([]);
    expect(errorsInRows("1 | <", "2 | <", "3 | <")).toEqual([]);
  });
});

describe("a place with nothing to join", () => {
  test("is a `<` in the first cell of a row", () => {
    expect(errorsInRows("1 | 2", "< | 3")).toEqual(["5 bad-table"]);
    expect(errorsIn({ head: ["< | b"], rows: ["1 | 2"] })).toEqual(["2 bad-table"]);
  });

  test("is a `^` in the first header row", () => {
    expect(errorsIn({ head: ["a | ^"], rows: ["1 | 2"] })).toEqual(["2 bad-table"]);
    expect(errorsIn({ head: ["a | b", "a | ^"], rows: ["1 | 2"] })).toEqual([]);
  });

  test("is a `^` in the first row below the delimiter row, however many header rows there are", () => {
    expect(errorsInRows("1 | ^", "2 | 3")).toEqual(["4 bad-table"]);
    expect(errorsIn({ head: ["a | b", "a | ^"], rows: ["1 | ^"] })).toEqual(["5 bad-table"]);
  });

  test("stays the text that it is, and the places after it join it", () => {
    const directive = directiveOf({ head: ["a | b | c"], rows: ["< | < | ^"] });
    expect(problemsOf(directive).map(({ line }) => line)).toEqual([4, 4]);
    const table = directive.children.at(-1) as Table;
    expect(table.rows[0]?.cells).toEqual([
      [{ type: "text", text: "<" }],
      { join: "before" },
      [{ type: "text", text: "^" }],
    ]);
  });

  test("is the only error, though the column holds numbers or dates", () => {
    const columns = [{ type: "number" }, { type: "date" }];
    expect(errorsIn({ columns, rows: ["< | ^"] })).toEqual(["6 bad-table", "6 bad-table"]);
  });
});
