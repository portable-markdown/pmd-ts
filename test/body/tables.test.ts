import { describe, expect, test } from "bun:test";
import { readBody } from "../../src/body.ts";
import { cellSource } from "../../src/source.ts";
import type { Cell } from "../../src/tree.ts";
import {
  blocksOf,
  bullets,
  cellsOf,
  codeBlock,
  codeSpan,
  directive,
  heading,
  inlines,
  link,
  paragraph,
  problemsOf,
  quote,
  soft,
  strong,
  tableOf,
} from "./trees.ts";

// Tables, by section 3.1.

/** What the cells of a table hold, the header rows first. */
function gridOf(...lines: string[]): { head: (string | Cell)[][]; rows: (string | Cell)[][] } {
  const { head, rows } = tableOf(...lines);
  return { head: cellsOf(head), rows: cellsOf(rows) };
}

describe("a table", () => {
  test("has header rows, a delimiter row that aligns its columns, and rows", () => {
    expect(
      blocksOf(
        "| Item | Price | Unit | Note |",
        "|:-----|------:|:----:|------|",
        "| Tea  | 3.50  | box  |      |",
      ),
    ).toEqual([
      {
        type: "table",
        line: 1,
        align: ["left", "right", "center", "none"],
        head: [
          {
            line: 1,
            cells: [inlines("Item"), inlines("Price"), inlines("Unit"), inlines("Note")],
          },
        ],
        rows: [{ line: 3, cells: [inlines("Tea"), inlines("3.50"), inlines("box"), []] }],
      },
    ]);
  });

  test("may have no row under the delimiter row", () => {
    expect(gridOf("| a |", "|---|")).toEqual({ head: [["a"]], rows: [] });
  });

  test("has as header rows all rows straight above it with as many cells", () => {
    const table = tableOf("| a | b |", "| c | d |", "|---|---|", "| e | f |");
    expect(cellsOf(table.head)).toEqual([
      ["a", "b"],
      ["c", "d"],
    ]);
    expect(table.head.map((row) => row.line)).toEqual([1, 2]);
    expect(table.line).toBe(1);
  });

  test("leaves what is above the header rows as a paragraph", () => {
    const [text, table] = blocksOf("| a |", "b", "| c | d |", "| e | f |", "|---|---|");
    expect(text).toEqual(paragraph(1, "| a |", soft, "b"));
    expect(table?.type === "table" && [table.line, cellsOf(table.head)]).toEqual([
      3,
      [
        ["c", "d"],
        ["e", "f"],
      ],
    ]);
  });

  test("has a first header row that starts and ends with a pipe, if it has several", () => {
    const [text, table] = blocksOf("a |", "| b |", "|---|");
    expect(text).toEqual(paragraph(1, "a |"));
    expect(table?.type === "table" && cellsOf(table.head)).toEqual([["b"]]);
  });

  test("needs a row with as many cells straight above its delimiter row", () => {
    expect(blocksOf("| a | b |", "|---|")).toEqual([paragraph(1, "| a | b |", soft, "|---|")]);
    expect(blocksOf("|---|", "| a |")).toEqual([paragraph(1, "|---|", soft, "| a |")]);
    expect(blocksOf("| a |", "", "|---|")).toEqual([paragraph(1, "| a |"), paragraph(3, "|---|")]);
    expect(blocksOf("# a", "|---|")).toEqual([heading(1, 1, "a"), paragraph(2, "|---|")]);
  });

  test("needs a pipe in the delimiter row and in the row above it", () => {
    expect(blocksOf("| a |", ":-:")).toEqual([paragraph(1, "| a |", soft, ":-:")]);
    expect(blocksOf("a", "|---|")).toEqual([paragraph(1, "a", soft, "|---|")]);
    expect(blocksOf("a \\| b", "--|--")).toEqual([paragraph(1, "a | b", soft, "--|--")]);
  });

  test("has a delimiter row of hyphens, with a colon at either end or at both", () => {
    expect(tableOf("| a | b | c | d |", "| - | :-: | -: |:---|").align).toEqual([
      "none",
      "center",
      "right",
      "left",
    ]);
    expect(blocksOf("|", "|")).toEqual([paragraph(1, "|", soft, "|")]);
    for (const row of ["| :: |", "| : |", "| - - |", "| -:- |", "| = |", "|  |", "|| - |"]) {
      expect(
        blocksOf("| a |", row).map((block) => block.type),
        row,
      ).toEqual(["paragraph"]);
    }
  });

  test("has a row of dashes under its delimiter row as a row like any other", () => {
    expect(gridOf("| a |", "|---|", "|---|", "| b |").rows).toEqual([["---"], ["b"]]);
  });

  test("ends at a blank line", () => {
    expect(blocksOf("| a |", "|---|", "", "| b |").at(-1)).toEqual(paragraph(4, "| b |"));
  });

  test("ends at the first line that starts another block", () => {
    for (const [line, block] of [
      ["# b", heading(3, 1, "b")],
      ["> b", quote(3, paragraph(3, "b"))],
      ["- b", bullets(3, [paragraph(3, "b")])],
      ["    b", codeBlock(3, "", "b")],
      [":: b", directive(3, "b")],
      ["***", { type: "rule", line: 3 }],
    ] as const) {
      expect(blocksOf("| a |", "|---|", line).slice(1), line).toEqual([block]);
    }
  });

  test("has every other line before that as a row", () => {
    expect(gridOf("| a |", "|---|", "b", "===", "2 | c").rows).toEqual([["b"], ["==="], ["2"]]);
  });

  test("may be in a quote, a list item and a directive", () => {
    const [outer] = blocksOf("> - ::: note", ">   | a |", ">   |---|", ">   | b |", ">   :::");
    expect(JSON.stringify(outer)).toContain('"rows":[{"line":4,');
  });

  test("ends a paragraph only with its header rows and its delimiter row", () => {
    expect(blocksOf("a", "| b |", "c")).toEqual([paragraph(1, "a", soft, "| b |", soft, "c")]);
  });
});

describe("a cell", () => {
  test("holds inlines, without the spaces and tabs around them", () => {
    expect(gridOf("|\t**a** b   |c|", "|---|---|").head).toEqual([
      [inlines(strong("a"), " b"), "c"],
    ]);
  });

  test("ends at a pipe wherever it stands, in a code span and in a link too", () => {
    expect(gridOf("| `a | b` |", "|---|---|").head).toEqual([["`a", "b`"]]);
    expect(gridOf("| [a|b](c) |", "|---|---|").head).toEqual([["[a", "b](c)"]]);
  });

  test("has a literal pipe written with a backslash, in a code span too", () => {
    expect(gridOf("| a \\| b | `c \\| \\d` |", "|---|---|").head).toEqual([
      ["a | b", inlines(codeSpan("c | \\d"))],
    ]);
    expect(gridOf("| a \\|| b |", "|---|---|").head).toEqual([["a |", "b"]]);
  });

  test("names the definitions of the body", () => {
    expect(blocksOf("| [a] |", "|---|", "", "[a]: b")).toHaveLength(1);
    expect(gridOf("| [a] |", "|---|", "", "[a]: b").head).toEqual([[inlines(link("b", "a"))]]);
  });

  test("may be empty", () => {
    expect(gridOf("| a | b |", "|---|---|", "| |  |", "|||").rows).toEqual([
      ["", ""],
      ["", ""],
    ]);
  });

  test("has beside it how it is written between its pipes", () => {
    const { head, rows } = tableOf("| *a* |", "|---|", "|  \\< |", "| b \\| `c\\|` |", "| |");
    const cells = [...head, ...rows].flatMap((row) => row.cells);
    expect(cells.map((cell) => cellSource.get(cell))).toEqual(["*a*", "\\<", "b \\| `c\\|`", ""]);
  });

  test("that the row does not have is written nowhere", () => {
    const [row] = tableOf("| a | b |", "|---|---|", "| c |").rows;
    expect(row?.cells).toEqual([inlines("c"), []]);
    expect(row?.cells.map((cell) => cellSource.get(cell))).toEqual(["c", undefined]);
  });
});

describe("the attribute block of a row", () => {
  test("follows the last pipe of a header row or of a row", () => {
    const { head, rows } = tableOf("| a | {#x}", "|---|", '| b |{.y z="1|2"}  ', "| c |");
    expect(head).toEqual([{ line: 1, id: "x", cells: [inlines("a")] }]);
    expect(rows).toEqual([
      { line: 3, classes: ["y"], attrs: { z: "1|2" }, cells: [inlines("b")] },
      { line: 4, cells: [inlines("c")] },
    ]);
    expect(problemsOf("| a | {#x}", "|---|", "| b | {.y}")).toEqual([]);
  });

  test("may be on each of several header rows", () => {
    const { head } = tableOf("| a | {#x}", "| b | {#y}", "|---|");
    expect(head.map((row) => row.id)).toEqual(["x", "y"]);
  });

  test("follows no delimiter row", () => {
    expect(blocksOf("| a |", "|---| {#x}")).toEqual([paragraph(1, "| a |", soft, "|---| {#x}")]);
  });

  test("is a cell if it is not valid or not the last thing on the line", () => {
    expect(
      gridOf("| a | b |", "|---|---|", "| c | {x} |", "| d | {#x} e", "| f | (#x}").rows,
    ).toEqual([
      ["c", "{x}"],
      ["d", "{#x} e"],
      ["f", "(#x}"],
    ]);
  });
});

describe("a row whose only pipe is its first character", () => {
  test("has no attribute block and no pipe at its end", () => {
    const lines = ["| a |", "|---|", "| {#x}"];
    expect(tableOf(...lines).rows).toEqual([{ line: 3, cells: [inlines("{#x}")] }]);
    expect(problemsOf(...lines)).toEqual(["3 bad-table"]);
  });

  test("may be the header row of a table of one column", () => {
    expect(tableOf("| {#x}", "|---|").head).toEqual([{ line: 1, cells: [inlines("{#x}")] }]);
    expect(problemsOf("| {#x}", "|---|")).toEqual(["1 bad-table"]);
    expect(blocksOf("| {#x}", "| a |", "|---|")[0]).toEqual(paragraph(1, "| {#x}"));
  });

  test("has no cell if nothing follows the pipe", () => {
    expect(blocksOf("|", "|---|")).toEqual([paragraph(1, "|", soft, "|---|")]);
    expect(gridOf("| a |", "|---|", "|").rows).toEqual([[""]]);
    expect(problemsOf("| a |", "|---|", "|")).toEqual(["3 bad-table"]);
  });
});

describe("a row that is not valid", () => {
  test("is one with fewer cells than the table has columns, and it gets empty ones", () => {
    const lines = ["| a | b |", "|---|---|", "| c |"];
    expect(gridOf(...lines).rows).toEqual([["c", ""]]);
    expect(problemsOf(...lines)).toEqual(["3 bad-table"]);
  });

  test("is one with more, and the cells with no column are not read", () => {
    const lines = ["| a |", "|---|", "| b | [c] <i> |", "", "[c]: d"];
    expect(gridOf(...lines).rows).toEqual([["b"]]);
    expect(problemsOf(...lines)).toEqual(["3 bad-table", "5 unused-definition"]);
  });

  test("is one without the pipe at its start, at its end, or without both", () => {
    const lines = ["| a | b |", "|---|---|", "c | d |", "| e | f", "g | h", "i"];
    expect(gridOf(...lines).rows).toEqual([
      ["c", "d"],
      ["e", "f"],
      ["g", "h"],
      ["i", ""],
    ]);
    expect(problemsOf(...lines)).toEqual([
      "3 bad-table",
      "4 bad-table",
      "5 bad-table",
      "6 bad-table",
    ]);
  });

  test("may be the header row or the delimiter row", () => {
    expect(gridOf("a | b", "---|---").head).toEqual([["a", "b"]]);
    expect(problemsOf("a | b", "---|---")).toEqual(["1 bad-table", "2 bad-table"]);
    expect(problemsOf("| a | b |", "---|---|")).toEqual(["2 bad-table"]);
    expect(problemsOf("| a |", "|---")).toEqual(["2 bad-table"]);
  });

  test("is told apart in what the error says", () => {
    const messages: string[] = [];
    readBody("| a | b |\n|---|---|\n| c |\nd | e\nf\n", 1, (_, code, message) => {
      messages.push(`${code}: ${message}`);
    });
    readBody("| a |\n|---|\n| b | c |\n", 1, (_, code, message) => {
      messages.push(`${code}: ${message}`);
    });
    expect(messages).toEqual([
      "bad-table: The row has 1 cell, and its table has 2 columns.",
      "bad-table: A row of a table starts with a pipe and ends with a pipe.",
      "bad-table: This line is a row of the table above it: put a blank line before it if it is text, or a pipe at each end if it is a row.",
      "bad-table: The row has 2 cells, and its table has 1 column.",
    ]);
  });

  test("is not one that ends with an attribute block after its last pipe", () => {
    expect(problemsOf("| a |", "|---|", "| b | {#c}")).toEqual([]);
    expect(problemsOf("| a |", "|---|", "b | {#c}")).toEqual(["3 bad-table"]);
  });
});
