import { describe, expect, test } from "bun:test";
import type { Block, List } from "../../src/tree.ts";
import {
  blocksOf,
  bullets,
  codeBlock,
  directive,
  heading,
  link,
  numbers,
  paragraph,
  problemsOf,
  quote,
  rule,
  soft,
} from "./trees.ts";

// Lists, by section 3.1.

describe("a list", () => {
  test("is bulleted with a hyphen, an asterisk or a plus sign before each item", () => {
    for (const mark of ["-", "*", "+"]) {
      expect(blocksOf(`${mark} a`, `${mark} b`), mark).toEqual([
        bullets(1, [paragraph(1, "a")], [paragraph(2, "b")]),
      ]);
    }
  });

  test("is ordered with one to nine digits and a dot or a parenthesis before each item", () => {
    expect(blocksOf("1. a", "2. b")).toEqual([
      numbers(1, 1, [paragraph(1, "a")], [paragraph(2, "b")]),
    ]);
    expect(blocksOf("123456789) a")).toEqual([numbers(1, 123456789, [paragraph(1, "a")])]);
    expect(blocksOf("1234567890. a")).toEqual([paragraph(1, "1234567890. a")]);
  });

  test("starts at its first number, whatever the others are", () => {
    expect(blocksOf("007. a", "3. b", "3. c")).toEqual([
      numbers(1, 7, [paragraph(1, "a")], [paragraph(2, "b")], [paragraph(3, "c")]),
    ]);
    expect(blocksOf("0. a")).toEqual([numbers(1, 0, [paragraph(1, "a")])]);
  });

  test("ends at an item with another mark, which starts another list", () => {
    expect(blocksOf("- a", "* b", "+ c")).toEqual([
      bullets(1, [paragraph(1, "a")]),
      bullets(2, [paragraph(2, "b")]),
      bullets(3, [paragraph(3, "c")]),
    ]);
    expect(blocksOf("1. a", "2) b", "- c")).toEqual([
      numbers(1, 1, [paragraph(1, "a")]),
      numbers(2, 2, [paragraph(2, "b")]),
      bullets(3, [paragraph(3, "c")]),
    ]);
  });

  test("goes on after blank lines, and not after another block", () => {
    expect(blocksOf("- a", "", "", "- b")).toEqual([
      bullets(1, [paragraph(1, "a")], [paragraph(4, "b")]),
    ]);
    expect(blocksOf("- a", "# b", "- c")).toEqual([
      bullets(1, [paragraph(1, "a")]),
      heading(2, 1, "b"),
      bullets(3, [paragraph(3, "c")]),
    ]);
  });

  test("may be in an item of a list", () => {
    expect(blocksOf("- a", "  - b", "    1. c", "- d")).toEqual([
      bullets(
        1,
        [paragraph(1, "a"), bullets(2, [paragraph(2, "b"), numbers(3, 1, [paragraph(3, "c")])])],
        [paragraph(4, "d")],
      ),
    ]);
    expect(blocksOf("- 1. a")).toEqual([bullets(1, [numbers(1, 1, [paragraph(1, "a")])])]);
  });
});

describe("the marker of a list item", () => {
  test("has a space, a tab or the end of the line after it", () => {
    expect(blocksOf("-a")).toEqual([paragraph(1, "-a")]);
    expect(blocksOf("1.a")).toEqual([paragraph(1, "1.a")]);
    expect(blocksOf("-\ta")).toEqual([bullets(1, [paragraph(1, "a")])]);
    expect(blocksOf("-")).toEqual([bullets(1, [])]);
  });

  test("ends a paragraph, but not if it has a number other than 1 or nothing after it", () => {
    expect(blocksOf("a", "- b")).toEqual([paragraph(1, "a"), bullets(2, [paragraph(2, "b")])]);
    expect(blocksOf("a", "1) b")).toEqual([paragraph(1, "a"), numbers(2, 1, [paragraph(2, "b")])]);
    expect(blocksOf("a", "2. b")).toEqual([paragraph(1, "a", soft, "2. b")]);
    expect(blocksOf("a", "*", "1.")).toEqual([paragraph(1, "a", soft, "*", soft, "1.")]);
  });

  test("with another number starts an item where the list goes on", () => {
    expect(blocksOf("1. a", "5. b")).toEqual([
      numbers(1, 1, [paragraph(1, "a")], [paragraph(2, "b")]),
    ]);
  });

  test("starts no item on a line that can be a rule", () => {
    expect(blocksOf("- - -", "* * *", "- a")).toEqual([
      rule(1),
      rule(2),
      bullets(3, [paragraph(3, "a")]),
    ]);
  });
});

describe("the content of a list item", () => {
  /** Whether a line with this indentation is in an item that starts so. */
  function isInItem(first: string, spaces: number): boolean {
    const [list, ...others] = blocksOf(first, "", " ".repeat(spaces) + "b");
    return list?.type === "list" && list.items[0]?.length === 2 && others.length === 0;
  }

  test("is indented as far as the text on the line of the marker", () => {
    for (const [first, spaces] of [
      ["- a", 2],
      ["1. a", 3],
      ["-   a", 4],
      ["-    a", 5],
      ["  - a", 4],
      ["   10) a", 7],
    ] as const) {
      expect(isInItem(first, spaces), first).toBe(true);
      expect(isInItem(first, spaces - 1), first).toBe(false);
    }
  });

  test("is code if it starts five spaces or more after the marker", () => {
    expect(blocksOf("-      a", "", "  b")).toEqual([
      bullets(1, [codeBlock(1, "", " a"), paragraph(3, "b")]),
    ]);
  });

  test("starts on the next line if nothing follows the marker, one space after it", () => {
    expect(blocksOf("-", "  a")).toEqual([bullets(1, [paragraph(2, "a")])]);
    expect(blocksOf("1.   ", "   # a")).toEqual([numbers(1, 1, [heading(2, 1, "a")])]);
    expect(blocksOf("-", " a")).toEqual([bullets(1, []), paragraph(2, "a")]);
  });

  test("ends with nothing in it at a second blank line", () => {
    expect(blocksOf("-", "", "  a")).toEqual([bullets(1, []), paragraph(3, "a")]);
    expect(blocksOf("-", "", "- a")).toEqual([bullets(1, [], [paragraph(3, "a")])]);
  });

  test("goes on after a blank line if it started on the line after the marker", () => {
    expect(blocksOf("-", "  a", "", "  b")).toEqual([
      bullets(1, [paragraph(2, "a"), paragraph(4, "b")]),
    ]);
  });

  test("goes on after any number of blank lines once it holds something", () => {
    expect(blocksOf("- a", "", "", "", "  b")).toEqual([
      bullets(1, [paragraph(1, "a"), paragraph(5, "b")]),
    ]);
  });

  test("ends at a line that is indented less, if the line goes on with no paragraph", () => {
    expect(blocksOf("- a", "b")).toEqual([bullets(1, [paragraph(1, "a", soft, "b")])]);
    expect(blocksOf("- # a", "b")).toEqual([bullets(1, [heading(1, 1, "a")]), paragraph(2, "b")]);
    expect(blocksOf("- a", "", " b")).toEqual([bullets(1, [paragraph(1, "a")]), paragraph(3, "b")]);
  });

  test("may be any blocks", () => {
    expect(blocksOf("- > a", "  > # b", "", "  ::: note", "  c", "  :::")).toEqual([
      bullets(1, [
        quote(1, paragraph(1, "a"), heading(2, 1, "b")),
        directive(4, "note", paragraph(5, "c")),
      ]),
    ]);
  });

  test("keeps the spaces of a blank line in a code block that go beyond the indentation", () => {
    expect(blocksOf("- ```", " ", "    ", "  a", "  ```")).toEqual([
      bullets(1, [codeBlock(1, "", "\n  \na")]),
    ]);
  });
});

describe("the box of a list item", () => {
  /** The boxes of the one list of a body, and the blocks of its first item. */
  function boxesOf(...lines: string[]): [ticked: List["ticked"], content: Block[] | undefined] {
    const [list, ...others] = blocksOf(...lines);
    if (list?.type !== "list" || others.length > 0) throw new Error("no single list");
    return [list.ticked, list.items[0]];
  }

  test("is `[ ]`, `[x]` or `[X]` at the start of the item, with a space after it", () => {
    expect(boxesOf("- [ ] a")).toEqual([[false], [paragraph(1, "a")]]);
    expect(boxesOf("- [x] a")).toEqual([[true], [paragraph(1, "a")]]);
    expect(boxesOf("1. [X] a")).toEqual([[true], [paragraph(1, "a")]]);
    expect(boxesOf("- [\t]\ta")).toEqual([[false], [paragraph(1, "a")]]);
    expect(boxesOf("-    [x]    a  ")).toEqual([[true], [paragraph(1, "a")]]);
  });

  test("has an entry for every item of its list, and a list with none has no entries", () => {
    const [ticked] = boxesOf("- a", "- [x] b", "- [ ] c", "", "- d");
    expect(ticked).toEqual([null, true, false, null]);
    const [list] = blocksOf("- a", "- [y] b");
    expect(Object.keys(list ?? {})).toEqual(["type", "line", "ordered", "items"]);
  });

  test("is nothing else", () => {
    for (const written of [
      "[x]a",
      "[]",
      "[-] a",
      "[  ] a",
      "\\[ ] a",
      "[x a",
      "(x) a",
      "[x) a",
      "(x] a",
      "[xx] a",
    ]) {
      const [ticked, content] = boxesOf(`- ${written}`);
      expect(ticked, written).toBeUndefined();
      expect(content, written).toEqual([paragraph(1, written.replace("\\", ""))]);
    }
  });

  test("stands on the line of the marker", () => {
    expect(boxesOf("-", "  [ ] a")).toEqual([undefined, [paragraph(2, "[ ] a")]]);
    expect(boxesOf("- a", "  [ ] b")).toEqual([undefined, [paragraph(1, "a", soft, "[ ] b")]]);
    expect(blocksOf("[x] a")).toEqual([paragraph(1, "[x] a")]);
    expect(blocksOf("> [x] a")).toEqual([quote(1, paragraph(1, "[x] a"))]);
  });

  test("is code five columns or more after the marker", () => {
    expect(boxesOf("-     [x] a")).toEqual([undefined, [codeBlock(1, "", "[x] a")]]);
  });

  test("starts a paragraph with what follows it, whatever that is", () => {
    for (const written of [
      "# a",
      "> a",
      "- a",
      "1. a",
      "```",
      "---",
      "::: note",
      ":: b",
      "[x] a",
    ]) {
      const [ticked, content] = boxesOf(`- [ ] ${written}`);
      expect(ticked, written).toEqual([false]);
      expect(content, written).toEqual([paragraph(1, written)]);
    }
    expect(boxesOf("- [ ] <div>")[1]).toEqual([
      { type: "paragraph", line: 1, content: [{ type: "html", text: "<div>" }] },
    ]);
  });

  test("comes before no definition on its line", () => {
    expect(boxesOf("- [ ] [a]: b")).toEqual([[false], [paragraph(1, "[a]: b")]]);
    expect(problemsOf("- [ ] [a]: b")).toEqual([]);
  });

  test("starts a paragraph that the line under it can make a heading or a table of", () => {
    expect(boxesOf("- [x] a", "  ---")).toEqual([[true], [heading(1, 2, "a")]]);
    const [ticked, content] = boxesOf("- [x] | a |", "  |---|");
    expect(ticked).toEqual([true]);
    expect(content?.map((block) => block.type)).toEqual(["table"]);
  });

  test("starts a paragraph that goes on as any other", () => {
    expect(boxesOf("- [ ] a", "b", "", "  c")).toEqual([
      [false],
      [paragraph(1, "a", soft, "b"), paragraph(4, "c")],
    ]);
  });

  test("may have nothing after it, and then blocks from the next line on", () => {
    expect(boxesOf("- [ ]")).toEqual([[false], []]);
    expect(boxesOf("- [x]  ", "  # a")).toEqual([[true], [heading(2, 1, "a")]]);
    expect(boxesOf("- [x]", "", "", "  a")).toEqual([[true], [paragraph(4, "a")]]);
    expect(blocksOf("- [x]", "a")).toEqual([
      { type: "list", line: 1, ordered: false, items: [[]], ticked: [true] },
      paragraph(2, "a"),
    ]);
  });

  test("with nothing after it ends a paragraph, since something follows the marker", () => {
    expect(blocksOf("a", "- [ ]").map((block) => block.type)).toEqual(["paragraph", "list"]);
  });

  test("is read before a link by reference, and after a link with a target or a name", () => {
    expect(boxesOf("- [x] a", "", "[x]: b", "")).toEqual([[true], [paragraph(1, "a")]]);
    expect(boxesOf("- [x](b) a")).toEqual([undefined, [paragraph(1, link("b", "x"), " a")]]);
    expect(blocksOf("[a]: b", "", "- [x][a]")).toEqual([
      bullets(3, [paragraph(3, link("b", "x"))]),
    ]);
  });

  test("belongs to the innermost item that starts on the line", () => {
    const [list] = blocksOf("- - [x] a");
    expect(list).toEqual(
      bullets(1, [
        { type: "list", line: 1, ordered: false, items: [[paragraph(1, "a")]], ticked: [true] },
      ]),
    );
  });
});
