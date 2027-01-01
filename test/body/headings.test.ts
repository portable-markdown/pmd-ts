import { describe, expect, test } from "bun:test";
import { blocksOf, bullets, emph, hard, having, heading, paragraph, soft } from "./trees.ts";

// Headings, by section 3.1, and the attribute blocks at their ends, by section 3.2.

describe("a heading", () => {
  test("has the level of its number of hashes, up to six", () => {
    expect(blocksOf("# a", "###### b")).toEqual([heading(1, 1, "a"), heading(2, 6, "b")]);
    expect(blocksOf("####### a")).toEqual([paragraph(1, "####### a")]);
  });

  test("has a space or a tab after its hashes", () => {
    expect(blocksOf("#\ta")).toEqual([heading(1, 1, "a")]);
    expect(blocksOf("#a")).toEqual([paragraph(1, "#a")]);
  });

  test("may have no text", () => {
    expect(blocksOf("#", "## ", "### ###")).toEqual([heading(1, 1), heading(2, 2), heading(3, 3)]);
  });

  test("is closed by a run of hashes after a space or a tab", () => {
    expect(blocksOf("# a #", "# b ######  ", "# c\t#")).toEqual([
      heading(1, 1, "a"),
      heading(2, 1, "b"),
      heading(3, 1, "c"),
    ]);
  });

  test("keeps hashes that are not a run after a space at the end of its line", () => {
    expect(blocksOf("# a#", "# b # c", "# d \\#")).toEqual([
      heading(1, 1, "a#"),
      heading(2, 1, "b # c"),
      heading(3, 1, "d #"),
    ]);
  });

  test("ends a paragraph", () => {
    expect(blocksOf("a", "# b", "c")).toEqual([
      paragraph(1, "a"),
      heading(2, 1, "b"),
      paragraph(3, "c"),
    ]);
  });

  test("holds inlines", () => {
    expect(blocksOf("# a *b*")).toEqual([heading(1, 1, "a ", emph("b"))]);
  });
});

describe("a heading over a line", () => {
  test("has level 1 over a line of `=` and level 2 over a line of `-`, of any length", () => {
    expect(blocksOf("a", "=", "", "b", "-", "", "c", "=====", "", "d", "-----  ")).toEqual([
      heading(1, 1, "a"),
      heading(4, 2, "b"),
      heading(7, 1, "c"),
      heading(10, 2, "d"),
    ]);
  });

  test("has all lines of the paragraph above the line", () => {
    expect(blocksOf("a  ", "*b", "c*", "===")).toEqual([
      heading(1, 1, "a", hard, emph("b", soft, "c")),
    ]);
  });

  test("needs a paragraph straight above the line", () => {
    expect(blocksOf("a", "", "===")).toEqual([paragraph(1, "a"), paragraph(3, "===")]);
    expect(blocksOf("# a", "===")).toEqual([heading(1, 1, "a"), paragraph(2, "===")]);
  });

  test("is not made by a line that has something else or a space between", () => {
    expect(blocksOf("a", "== =")).toEqual([paragraph(1, "a", soft, "== =")]);
    expect(blocksOf("a", "=-")).toEqual([paragraph(1, "a", soft, "=-")]);
  });

  test("may be in a list item, with the line in the item too", () => {
    expect(blocksOf("- a", "  ===")).toEqual([bullets(1, [heading(1, 1, "a")])]);
  });
});

describe("the attribute block of a heading", () => {
  test("ends the line", () => {
    expect(blocksOf('# Terms {#terms .legal note="a b"}')).toEqual([
      having(heading(1, 1, "Terms"), {
        id: "terms",
        classes: ["legal"],
        attrs: { note: "a b" },
      }),
    ]);
    expect(blocksOf("# a {#b} c")).toEqual([heading(1, 1, "a {#b} c")]);
  });

  test("comes after the run of hashes that closes the heading", () => {
    expect(blocksOf("# a # {#b}")).toEqual([having(heading(1, 1, "a"), { id: "b" })]);
    expect(blocksOf("# a {#b} #")).toEqual([heading(1, 1, "a {#b}")]);
  });

  test("ends the last line of the text over a line of `=` or of `-`", () => {
    expect(blocksOf("a", "b {#c}", "===")).toEqual([
      having(heading(1, 1, "a", soft, "b"), { id: "c" }),
    ]);
    expect(blocksOf("a {#c}", "b", "---")).toEqual([heading(1, 2, "a {#c}", soft, "b")]);
  });

  test("starts after a space or a tab", () => {
    for (const line of ["# a {#b}", "# a\t{#b}", "# a \t {#b}", "# a #\t{#b}"]) {
      expect(blocksOf(line), line).toEqual([having(heading(1, 1, "a"), { id: "b" })]);
    }
    expect(blocksOf("a\t{#b}", "===")).toEqual([having(heading(1, 1, "a"), { id: "b" })]);
    expect(blocksOf("# a{#b}")).toEqual([heading(1, 1, "a{#b}")]);
    expect(blocksOf("# a \\{#b}")).toEqual([heading(1, 1, "a {#b}")]);
  });

  test("is text where it has the last line of the heading to itself", () => {
    for (const line of ["{#b}", "  {#b}", "\t{#b}"]) {
      expect(blocksOf("a", line, "==="), line).toEqual([heading(1, 1, "a", soft, "{#b}")]);
    }
  });

  test("may be all that the heading has", () => {
    expect(blocksOf("# {#b}")).toEqual([having(heading(1, 1), { id: "b" })]);
    expect(blocksOf("{#b}", "===")).toEqual([having(heading(1, 1), { id: "b" })]);
  });

  test("starts at the first brace from which the rest of the line is one block", () => {
    expect(blocksOf("# a {b} {#c}")).toEqual([having(heading(1, 1, "a {b}"), { id: "c" })]);
    expect(blocksOf("# a {#b} {#c}")).toEqual([having(heading(1, 1, "a {#b}"), { id: "c" })]);
    expect(blocksOf('# a {b="{c}"}')).toEqual([
      having(heading(1, 1, "a"), { attrs: { b: "{c}" } }),
    ]);
  });

  test("is text if it is not valid", () => {
    expect(blocksOf("# The set {a, b}")).toEqual([heading(1, 1, "The set {a, b}")]);
    expect(blocksOf("# a {#b #c}")).toEqual([heading(1, 1, "a {#b #c}")]);
  });

  test("belongs to no paragraph", () => {
    expect(blocksOf("a {#b}")).toEqual([paragraph(1, "a {#b}")]);
  });
});
