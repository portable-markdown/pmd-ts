// The tables of the specification and of its samples, read from their text.

import { describe, expect, test } from "bun:test";
import { readBody } from "../../src/body.ts";
import { read } from "../../src/index.ts";
import type { Problem } from "../../src/problem.ts";
import { readTables } from "../../src/table.ts";
import type { Block, Cell, Table } from "../../src/tree.ts";

/** The blocks of a body with their tables read, and the errors in it as lines and codes. */
function readText(text: string): { blocks: Block[]; errors: string[] } {
  const problems: Problem[] = [];
  const report = (line: number, code: Problem["code"], message: string): void => {
    problems.push({ line, code, message });
  };
  const blocks = readBody(text, 1, report);
  readTables(blocks, report);
  problems.sort((a, b) => a.line - b.line);
  return { blocks, errors: problems.map(({ line, code }) => `${line} ${code}`) };
}

function errorsIn(...lines: string[]): string[] {
  return readText(`${lines.join("\n")}\n`).errors;
}

/** The table in the first of the blocks that is a `table` directive. */
function tableIn(blocks: readonly Block[]): Table | undefined {
  for (const block of blocks) {
    if (block.type !== "directive" || block.name !== "table") continue;
    return block.children.find((child) => child.type === "table");
  }
  return undefined;
}

/** A row as its cells are shown, with `<` and `^` for the places that join another. */
function shown(cells: readonly Cell[]): string {
  return cells
    .map((cell) => {
      if (!Array.isArray(cell)) return cell.join === "before" ? "<" : "^";
      return cell.map((inline) => (inline.type === "text" ? inline.text : inline.type)).join("");
    })
    .join("|");
}

/** The code blocks of section 3.5 of the specification that hold a table. */
async function examples(): Promise<string[]> {
  const text = await Bun.file(`${import.meta.dir}/../../spec/SPEC.md`).text();
  const section = text.slice(text.indexOf("### 3.5 "), text.indexOf("### 3.6 "));
  return section
    .split("```")
    .filter((_, index) => index % 2 === 1)
    .map((block) => block.replace(/^\n/, ""))
    .filter((block) => block.startsWith("::: table"));
}

describe("the examples of section 3.5", () => {
  test("are three tables without an error", async () => {
    const texts = await examples();
    expect(texts).toHaveLength(3);
    for (const text of texts) expect(readText(text).errors).toEqual([]);
  });

  test("the second has cells that take several places", async () => {
    const [, second = ""] = await examples();
    const table = tableIn(readText(second).blocks);
    expect(table?.head.map(({ cells }) => shown(cells))).toEqual([
      "Region|2025|<|2026|<",
      "^|Net|VAT|Net|VAT",
    ]);
    expect(table?.rows.map(({ cells }) => shown(cells))).toEqual([
      "North|120|26|140|31",
      "South|80|18|no figures|<",
    ]);
  });

  test("the third has an error where a number of it is changed", async () => {
    const [, , third = ""] = await examples();
    const lineOf = (text: string): number =>
      third.split("\n").findIndex((l) => l.includes(text)) + 1;
    const changed = (from: string, to: string): string[] =>
      readText(third.replace(from, to)).errors;
    expect(changed("| 54.00 |", "| 54.01 |")).toEqual([
      `${lineOf("Paper")} wrong-value`,
      `${lineOf("Subtotal")} wrong-value`,
    ]);
    expect(changed("284.24", "284.2")).toEqual([`${lineOf("VAT")} bad-cell`]);
    expect(changed("1576.24", "")).toEqual([`${lineOf("Total |")} wrong-value`]);
    expect(changed("subtotal + vat", "subtotal + tax")).toEqual([
      `${lineOf("Total |")} bad-formula`,
    ]);
    expect(changed("qty * price", "qty * unit_price")).toEqual(["5 bad-formula"]);
  });
});

describe("the samples of the specification", () => {
  const sample = async (name: string): Promise<string> =>
    Bun.file(`${import.meta.dir}/../../spec/samples/${name}.pmd`).text();

  test("the invoice has totals that take three columns, and formulas that hold", async () => {
    const text = await sample("invoice");
    const { document, problems } = read(text);
    expect(problems).toEqual([]);
    expect(tableIn(document?.body ?? [])?.rows.map(({ cells }) => shown(cells))).toEqual([
      "Paper, A4, 80 g|1200|4.50|5400.00",
      "Toner, black|20|61.90|1238.00",
      "Envelopes, C5|350|0.12|42.00",
      "Returned pallet|1|-18.00|-18.00",
      "Subtotal|<|<|6662.00",
      "VAT 22%|<|<|1465.64",
      "Total due|<|<|8127.64",
    ]);
  });

  test("the invoice has an error for each number of it that is changed", async () => {
    const text = await sample("invoice");
    const codes = (from: string, to: string): string[] =>
      read(text.replace(from, to)).problems.map(({ code }) => code);
    expect(codes("5400.00", "5500.00")).toEqual(["wrong-value", "wrong-value"]);
    expect(codes("1465.64", "1465.65")).toEqual(["wrong-value", "wrong-value"]);
    expect(codes("8127.64", "8,127.64")).toEqual(["bad-cell"]);
    expect(codes("2026-11-25", "25 November")).toEqual(["bad-cell"]);
  });

  test("the report has a table with no directive, whose cells are text", async () => {
    const { document, problems } = read(await sample("report"));
    expect(problems).toEqual([]);
    const table = document?.body.find((block) => block.type === "table");
    expect(table?.type === "table" && table.rows.map(({ cells }) => shown(cells))).toEqual([
      "Europe|4.1|4.8|+17%",
      "Americas|6.3|6.9|+10%",
      "Asia|2.2|2.4|+9%",
    ]);
  });
});

describe("a table that is read from its text", () => {
  test("joins only cells that are written `<` or `^`", () => {
    const { blocks, errors } = readText(
      [
        "::: table",
        "| a | b | c |",
        "|--|--|--|",
        "| 1 | < | \\< |",
        "| ^ | ^ | &lt; |",
        ":::",
      ].join("\n"),
    );
    expect(errors).toEqual([]);
    expect(tableIn(blocks)?.rows.map(({ cells }) => shown(cells))).toEqual(["1|<|<", "^|^|<"]);
    expect(tableIn(blocks)?.rows[0]?.cells[2]).toEqual([{ type: "text", text: "<" }]);
  });

  test("joins none if no directive is around it", () => {
    const { blocks, errors } = readText("| a | b |\n|--|--|\n| < | ^ |\n");
    expect(errors).toEqual([]);
    expect(blocks[0]?.type === "table" && blocks[0].rows[0]?.cells).toEqual([
      [{ type: "text", text: "<" }],
      [{ type: "text", text: "^" }],
    ]);
  });

  test("has numbers with tabs and spaces around them, and none between their digits", () => {
    const table = (cell: string): string[] =>
      errorsIn("::: table", ":: column {type=number}", "", "| n |", "|--|", `|${cell}|`, ":::");
    expect(table("  12\t ")).toEqual([]);
    expect(table("12")).toEqual([]);
    expect(table("  ")).toEqual([]);
    for (const cell of [" 1 2 ", " \\12 ", " `12` ", " **12** ", " &#49;2 ", "\u{A0}12"]) {
      expect(table(cell), cell).toEqual(["6 bad-cell"]);
    }
  });

  test("is found in a list, a quote and a directive, and outside any directive too", () => {
    const wrong = ["::: table", ":: column {type=number}", "| n |", "|--|", "| x |", ":::"];
    expect(errorsIn(...wrong.map((line) => `> ${line}`))).toEqual(["5 bad-cell"]);
    expect(errorsIn("- a", "", ...wrong.map((line) => `  ${line}`))).toEqual(["7 bad-cell"]);
    expect(errorsIn("::: note", ...wrong, ":::")).toEqual(["6 bad-cell"]);
    expect(errorsIn("| a |", "|--|", '| 1 | {for=a is="1"}')).toEqual(["3 bad-formula"]);
    expect(errorsIn("- | a | {for=a}", "  |--|", "  | 1 |")).toEqual(["1 bad-formula"]);
  });

  test("is one of a `table` directive also if it is not directly in it", () => {
    const rows = ["> | a |", "> |--|", '> | 1 | {for=a is="1"}'];
    expect(errorsIn("::: table", ...rows, ":::")).toEqual(["2 bad-table"]);
  });

  test("may have a caption of several lines, before it or after it", () => {
    const rows = ["| a |", "|--|", "| 1 |"];
    expect(errorsIn("::: table", "A caption", "of two lines", "", ...rows, ":::")).toEqual([]);
    expect(errorsIn("::: table", ...rows, "", "A caption", "of two lines", ":::")).toEqual([]);
  });

  test("is missing where its rows are read as text", () => {
    expect(errorsIn("::: table", "| a |", "| 1 |", ":::")).toEqual(["1 bad-table"]);
    expect(errorsIn("::: table", "| a |", "|-;|", "| 1 |", "", "A caption", ":::")).toEqual([
      "1 bad-table",
    ]);
  });

  test("has its own error for a row with too few cells, and none for a type of them", () => {
    const table = ["::: table", ":: column {}", ":: column {type=number}", "| a | b |", "|--|--|"];
    expect(errorsIn(...table, "| 1 |", ":::")).toEqual(["6 bad-table"]);
  });

  test("has no error for a formula that is about a cell that a row lacks, or that reads it", () => {
    const columns = [":: column {name=a type=number}", ':: column {name=b type=number is="a * 2"}'];
    const head = ["::: table", ...columns, "| a | b |", "|--|--|"];
    const sum = '| | 9 | {for=b is="sum(above)"}';
    expect(errorsIn(...head, "| 1 | 2 |", "| 2 |", sum, ":::")).toEqual(["7 bad-table"]);
    expect(errorsIn(...head, "| 1 | 2 |", "| 2 | |", sum, ":::")).toEqual([
      "7 wrong-value",
      "8 wrong-value",
    ]);
  });
});
