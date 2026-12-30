import { describe, expect, test } from "bun:test";
import { readBody } from "../../src/body.ts";
import {
  blocksOf,
  bullets,
  codeBlock,
  directive,
  heading,
  htmlBlock,
  numbers,
  paragraph,
  quote,
  rule,
  soft,
} from "./trees.ts";

// Paragraphs, quotes and rules, and what spaces and tabs before a block say,
// by section 3.1.

describe("a paragraph", () => {
  test("is consecutive lines of text", () => {
    expect(blocksOf("a", "b", "", "c")).toEqual([paragraph(1, "a", soft, "b"), paragraph(4, "c")]);
  });

  test("ends at a line of only spaces and tabs too", () => {
    expect(blocksOf("a", " \t ", "b")).toEqual([paragraph(1, "a"), paragraph(3, "b")]);
  });

  test("ends at the start of any other block", () => {
    for (const [line, type] of [
      ["# b", "heading"],
      ["```", "code"],
      ["> b", "quote"],
      ["* b", "list"],
      ["1. b", "list"],
      ["***", "rule"],
      ["::: b", "directive"],
      [":: b", "directive"],
      ["<div>", "html"],
    ] as const) {
      expect(blocksOf("a", line).map((block) => block.type)).toEqual(["paragraph", type]);
    }
  });

  test("has lines after the first that are indented by any number of spaces", () => {
    expect(blocksOf("a", "  b", "          c", "\td")).toEqual([
      paragraph(1, "a", soft, "b", soft, "c", soft, "d"),
    ]);
  });

  test("has no spaces and tabs at its end", () => {
    expect(blocksOf("a  ")).toEqual([paragraph(1, "a")]);
    expect(blocksOf("a\t")).toEqual([paragraph(1, "a")]);
  });
});

describe("a quote", () => {
  test("is lines that begin with `>`, with one space after it or none", () => {
    expect(blocksOf("> a", ">b", ">", ">  c")).toEqual([
      quote(1, paragraph(1, "a", soft, "b"), paragraph(4, "c")),
    ]);
  });

  test("holds blocks", () => {
    expect(blocksOf("> # a", "> - b", "> > c", ">     d")).toEqual([
      quote(
        1,
        heading(1, 1, "a"),
        bullets(2, [paragraph(2, "b")]),
        quote(3, paragraph(3, "c", soft, "d")),
      ),
    ]);
    expect(blocksOf(">     a")).toEqual([quote(1, codeBlock(1, "", "a"))]);
  });

  test("holds what stands straight after its mark as it is written", () => {
    expect(blocksOf("><!-- a", ">\t><!-- b")).toEqual([
      quote(1, htmlBlock(1, "<!-- a\n  ><!-- b")),
    ]);
    expect(blocksOf(">\t><!-- a")).toEqual([quote(1, quote(1, htmlBlock(1, "<!-- a")))]);
  });

  test("ends at a blank line", () => {
    expect(blocksOf("> a", "", "> b")).toEqual([
      quote(1, paragraph(1, "a")),
      quote(3, paragraph(3, "b")),
    ]);
  });

  test("may be empty", () => {
    expect(blocksOf(">")).toEqual([quote(1)]);
  });
});

describe("a line that goes on with a paragraph", () => {
  test("need not repeat the mark of the quote or the indentation of the item", () => {
    expect(blocksOf("> a", "b")).toEqual([quote(1, paragraph(1, "a", soft, "b"))]);
    expect(blocksOf("- a", "b")).toEqual([bullets(1, [paragraph(1, "a", soft, "b")])]);
    expect(blocksOf("> 1. > a", "b", "> c")).toEqual([
      quote(1, numbers(1, 1, [quote(1, paragraph(1, "a", soft, "b", soft, "c"))])),
    ]);
  });

  test("starts no other block", () => {
    expect(blocksOf("> a", "# b")).toEqual([quote(1, paragraph(1, "a")), heading(2, 1, "b")]);
    expect(blocksOf("> a", "- b")).toEqual([
      quote(1, paragraph(1, "a")),
      bullets(2, [paragraph(2, "b")]),
    ]);
    expect(blocksOf("> a", "---")).toEqual([quote(1, paragraph(1, "a")), rule(2)]);
  });

  test("goes on with a paragraph only", () => {
    expect(blocksOf("> # a", "b")).toEqual([quote(1, heading(1, 1, "a")), paragraph(2, "b")]);
    expect(blocksOf(">     a", "    b")).toEqual([
      quote(1, codeBlock(1, "", "a")),
      codeBlock(2, "", "b"),
    ]);
    expect(blocksOf("> a", ">", "b")).toEqual([quote(1, paragraph(1, "a")), paragraph(3, "b")]);
  });

  test("makes no heading of it", () => {
    expect(blocksOf("> a", "===")).toEqual([quote(1, paragraph(1, "a", soft, "==="))]);
    expect(blocksOf("- a", "===")).toEqual([bullets(1, [paragraph(1, "a", soft, "===")])]);
  });

  test("is no row of a table", () => {
    expect(blocksOf("> | a |", "|---|")).toEqual([quote(1, paragraph(1, "| a |", soft, "|---|"))]);
    expect(blocksOf("> a", "| b |", "> |---|")).toEqual([
      quote(1, paragraph(1, "a", soft, "| b |", soft, "|---|")),
    ]);
    expect(blocksOf("> | a |", "> |---|", "| b |").map((block) => block.type)).toEqual([
      "quote",
      "paragraph",
    ]);
  });

  test("closes a directive around the quote that holds the paragraph", () => {
    expect(blocksOf("::: note", "> a", ":::", "b")).toEqual([
      directive(1, "note", quote(2, paragraph(2, "a"))),
      paragraph(4, "b"),
    ]);
  });
});

describe("a rule", () => {
  test("is three or more hyphens, asterisks or underscores", () => {
    expect(blocksOf("***", "---", "___", "_ _ _", "* \t* * *  ", "----------")).toEqual(
      [1, 2, 3, 4, 5, 6].map(rule),
    );
  });

  test("has one kind of mark, at least three of them, and nothing else on its line", () => {
    for (const line of ["--", "__", "-*-", "--- a", "a ---", "+++", "==="]) {
      expect(blocksOf(line), line).toEqual([paragraph(1, line)]);
    }
  });

  test("ends a paragraph, but hyphens under a paragraph make a heading of it", () => {
    expect(blocksOf("a", "***", "b", "- - -")).toEqual([
      paragraph(1, "a"),
      rule(2),
      paragraph(3, "b"),
      rule(4),
    ]);
    expect(blocksOf("a", "---")).toEqual([heading(1, 2, "a")]);
  });
});

describe("one to three spaces before a block", () => {
  test("say nothing", () => {
    for (const indent of [" ", "  ", "   "]) {
      const blocks = blocksOf(
        ...["# a", "> b", "", "- c", "", "***", "", "d", "===", "", "e", "", "::: f", ":::"].map(
          (line) => (line === "" ? "" : indent + line),
        ),
      );
      expect(blocks, `"${indent}"`).toEqual([
        heading(1, 1, "a"),
        quote(2, paragraph(2, "b")),
        bullets(4, [paragraph(4, "c")]),
        rule(6),
        heading(8, 1, "d"),
        paragraph(11, "e"),
        directive(13, "f"),
      ]);
    }
  });

  test("say nothing before a row of a table", () => {
    const [table] = blocksOf("| a |", "  |---|", "   | b |", " | c |");
    expect(table?.type === "table" && [table.head.length, table.rows.length]).toEqual([1, 2]);
  });
});

describe("four spaces before a line", () => {
  test("make code of it where no paragraph is open", () => {
    for (const line of ["# a", "> a", "- a", "***", "::: a", ":: a", "```", "<div>", "[a]: b"]) {
      expect(blocksOf("    " + line), line).toEqual([codeBlock(1, "", line)]);
    }
  });

  test("make it a line of the paragraph that is open", () => {
    for (const line of ["# b", "> b", "- b", "***", "::: b", "===", "---", "|---|"]) {
      expect(blocksOf("a", "    " + line).map((block) => block.type)).toEqual(["paragraph"]);
    }
  });
});

describe("a tab", () => {
  test("indents a line up to the next column that is a multiple of four", () => {
    expect(blocksOf("\ta")).toEqual([codeBlock(1, "", "a")]);
    expect(blocksOf("  \ta")).toEqual([codeBlock(1, "", "a")]);
    expect(blocksOf(" \t  a")).toEqual([codeBlock(1, "", "  a")]);
  });

  test("after the marker of a list item is as many spaces as it takes to that column", () => {
    expect(blocksOf("-\ta", "", "    b", "", "   c")).toEqual([
      bullets(1, [paragraph(1, "a"), paragraph(3, "b")]),
      paragraph(5, "c"),
    ]);
    expect(blocksOf("-\t\ta")).toEqual([bullets(1, [codeBlock(1, "", "  a")])]);
  });

  test("after the `>` of a quote is one space of the mark, and the others are of the content", () => {
    expect(blocksOf(">\ta")).toEqual([quote(1, paragraph(1, "a"))]);
    expect(blocksOf(">\t\ta")).toEqual([quote(1, codeBlock(1, "", "  a"))]);
  });

  test("stays a tab in a code block", () => {
    expect(blocksOf("\ta\tb", "\t\tc")).toEqual([codeBlock(1, "", "a\tb\n\tc")]);
    expect(blocksOf("```", "\ta", "```")).toEqual([codeBlock(1, "", "\ta")]);
  });

  test("of which a part is taken away is the spaces that are left of it", () => {
    expect(blocksOf(" ```", "\ta", " ```")).toEqual([codeBlock(1, "", "   a")]);
    expect(blocksOf("- ```", "\ta", "\t\tb", "  ```")).toEqual([
      bullets(1, [codeBlock(1, "", "  a\n  \tb")]),
    ]);
  });

  test("stays a tab in a paragraph", () => {
    expect(blocksOf("a\tb")).toEqual([paragraph(1, "a\tb")]);
  });
});

describe("the line of a block", () => {
  test("is counted from the line that the text starts on", () => {
    expect(readBody("a\n\n> - b\n", 7, () => {})).toEqual([
      paragraph(7, "a"),
      quote(9, bullets(9, [paragraph(9, "b")])),
    ]);
  });

  test("of a paragraph after definitions is the one that its text starts on", () => {
    expect(blocksOf("[a]: b", "[c]: d", "e")).toEqual([paragraph(3, "e")]);
  });
});

describe("the text of a body", () => {
  test("may be empty", () => {
    expect(blocksOf("")).toEqual([]);
    expect(blocksOf("", "  ", "")).toEqual([]);
  });

  test("may go without the line feed at its end", () => {
    expect(readBody("a", 1, () => {})).toEqual([paragraph(1, "a")]);
    expect(readBody("```\na\n```", 1, () => {})).toEqual([codeBlock(1, "", "a")]);
    expect(readBody("", 1, () => {})).toEqual([]);
  });

  test("has U+FFFD in place of U+0000", () => {
    expect(blocksOf("a\0")).toEqual([paragraph(1, "a\u{fffd}")]);
  });
});
