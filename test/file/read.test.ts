import { describe, expect, test } from "bun:test";
import { read, type Block } from "../../src/index.ts";
import { errorsIn, fileWith } from "./files.ts";

/** A `table` directive with one number, which is right if it is written `1`. */
function table(cell: string): string {
  return `::: table
:: column {name=a type=number}
:: column

| A | < |
|--|--|
| ${cell} | b |
:::
`;
}

/** The lines of a text, each after the same characters. */
function after(characters: string, text: string): string {
  const lines = text.slice(0, -1).split("\n");
  return lines.map((line) => `${characters}${line}\n`).join("");
}

describe("reading a whole file", () => {
  test("a `table` directive is checked wherever it stands", () => {
    const places = (cell: string) => ({
      body: `${table(cell)}\n${after("> ", table(cell))}\n- a\n\n${after("  ", table(cell))}`,
      after: `%PMD:comments\n::: comment {by=a}\n${table(cell)}:::\n`,
    });
    expect(errorsIn(fileWith(places("1")))).toEqual([]);
    expect(errorsIn(fileWith(places("x")))).toEqual([
      "10 bad-cell",
      "19 bad-cell",
      "30 bad-cell",
      "40 bad-cell",
    ]);
  });

  test("a table that is in no directive is checked too: none of its rows has a formula", () => {
    const plain = '| A |\n|--|\n| 1 | {is="1"}\n';
    const source = fileWith({
      body: `${plain}\n${after("> ", plain)}`,
      after: `%PMD:comments\n::: comment {by=a}\n${plain}:::\n`,
    });
    expect(errorsIn(source)).toEqual(["6 bad-formula", "10 bad-formula", "15 bad-formula"]);
  });

  test("hidden text is one error for one place, in the body and in a comment", () => {
    const written = "\u{200B}\u{200B}\u{200B}";
    const byNumber = "&#x200B;&#x200B;&#x200B;";
    const errors = (hidden: string) => {
      const comment = `%PMD:comments\n::: comment {by=a}\nc${hidden}d\n:::\n`;
      return errorsIn(fileWith({ body: `a${hidden}b\n`, after: comment }));
    };
    expect(errors(written)).toEqual(["4 hidden-text", "7 hidden-text"]);
    expect(errors(byNumber)).toEqual(["4 hidden-text", "7 hidden-text"]);
  });

  test("a place that joins a cell says so in the tree, in a `table` directive alone", () => {
    const head = (blocks: Block[] | undefined) =>
      blocks?.flatMap((block) => (block.type === "table" ? block.head : []))[0]?.cells;
    const a = [{ type: "text", text: "A" }];
    const [directive] = read(fileWith({ body: table("1") })).document?.body ?? [];
    expect(head(directive?.type === "directive" ? directive.children : [])).toEqual([
      a,
      { join: "before" },
    ]);
    const plain = read(fileWith({ body: "| A | < |\n|--|--|\n" })).document?.body;
    expect(head(plain)).toEqual([a, [{ type: "text", text: "<" }]]);
  });

  test("a line that shows a section marker is written with a backslash", () => {
    const source = fileWith({ body: "\\%PMD:body\n\n```\n\\%PMD:end\n```\n" });
    expect(errorsIn(source)).toEqual([]);
    expect(read(source).document?.body).toEqual([
      { type: "paragraph", line: 4, content: [{ type: "text", text: "%PMD:body" }] },
      { type: "code", line: 6, info: "", text: "%PMD:end" },
    ]);
  });

  test("a document that is not valid is there with all that can be told", () => {
    const source = `%PMD-0.1
%PMD:body
# One {#a}

# Two {#a}

![x](x.png)
%PMD:meta
date: today
%PMD:asset A image/png base64
QUI=
%PMD:form
b: c
`;
    expect(errorsIn(source)).toEqual([
      "2 section-order",
      "5 duplicate-id",
      "7 external-image",
      "9 bad-meta",
      "10 bad-asset",
      "13 missing-end",
      "13 bad-form",
    ]);
    const { document, bytes } = read(source);
    expect(document?.meta).toEqual([["date", "today"]]);
    expect(document?.body).toHaveLength(3);
    expect(document?.assets).toEqual([
      { id: "A", mediaType: "image/png", encoding: "base64", line: 10 },
    ]);
    expect(document?.form).toEqual([["b", "c"]]);
    expect(bytes("A")).toHaveLength(2);
  });

  test("the errors of the body, of the form and of the comments come in the order of the lines", () => {
    const source = fileWith({
      meta: "lang: x\n",
      body: ":field{name=A}\n\n<b>\n\n[x](y)\n",
      after: "%PMD:form\nc: d\n%PMD:comments\nText.\n",
    });
    expect(errorsIn(source)).toEqual([
      "3 bad-meta",
      "5 bad-field",
      "7 raw-html",
      "9 relative-link",
      "11 bad-form",
      "13 bad-comment",
    ]);
  });

  test("what is wrong twice in one way on a line is told once, and on another line again", () => {
    const body = "<b>a</b>\n<i>\n\n[a](x.pmd) [b](x.pmd) [c](y.pmd)\n";
    expect(errorsIn(fileWith({ body }))).toEqual([
      "4 raw-html",
      "5 raw-html",
      "7 relative-link",
      "7 relative-link",
    ]);
  });
});
