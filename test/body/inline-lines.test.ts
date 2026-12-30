import { describe, expect, test } from "bun:test";
import { readBody } from "../../src/body.ts";
import { lineOf } from "../../src/source.ts";
import type { Block, Inline } from "../../src/tree.ts";

// The lines on which links, images and inline directives start, which the
// checks of a file report, and which the tree does not have.

/** The links, images and inline directives of some blocks, in the order of the text. */
function* startsIn(blocks: readonly Block[]): Generator<Inline> {
  for (const block of blocks) {
    if (block.type === "heading" || block.type === "paragraph") yield* startsAmong(block.content);
    if (block.type === "quote" || block.type === "directive") yield* startsIn(block.children);
    if (block.type === "list") yield* startsIn(block.items.flat());
    if (block.type === "table") {
      const cells = [...block.head, ...block.rows].flatMap((row) => row.cells);
      for (const cell of cells) if (Array.isArray(cell)) yield* startsAmong(cell);
    }
  }
}

function* startsAmong(content: readonly Inline[]): Generator<Inline> {
  for (const inline of content) {
    if (["link", "image", "directive"].includes(inline.type)) yield inline;
    if ("content" in inline) yield* startsAmong(inline.content);
  }
}

/** The lines in a body of these lines, whose first line is line 1. */
function linesIn(...lines: string[]): (number | undefined)[] {
  const blocks = readBody(lines.join("\n") + "\n", 1, () => {});
  return Array.from(startsIn(blocks), (inline) => lineOf.get(inline));
}

describe("a link, an image and an inline directive", () => {
  test("have the line of their first character", () => {
    expect(
      linesIn("a [b](c)", "<de:f> ![f](g)", "", ":h[i]", "a :j{#k} [l][]", "", "[l]: m"),
    ).toEqual([1, 2, 2, 4, 5, 5]);
  });

  test("have the line that they start on if they go on over more", () => {
    expect(linesIn("[a", "b](c) :d[", "e", "[f](g)", "] ![h", "i](j)")).toEqual([1, 2, 4, 5]);
  });

  test("have the line of the file", () => {
    const starts = [...startsIn(readBody("a\n[b](c)\n", 41, () => {}))];
    expect(starts.map((inline) => lineOf.get(inline))).toEqual([42]);
  });

  test("count the line ends in a code span, in HTML and in the name of a definition", () => {
    expect(linesIn("`a", "b` [c](d)")).toEqual([2]);
    expect(linesIn("<b", "c> <!--", "--> [d](e)")).toEqual([3]);
    expect(linesIn("[a][b", "c] [d](e)", "", "[b c]: f")).toEqual([1, 2]);
    expect(linesIn("a\\", "b  ", "[c](d)")).toEqual([3]);
  });

  test("count the line ends beside a target and in a title", () => {
    expect(linesIn("[a](", "b", ") [c](d)")).toEqual([1, 3]);
    expect(linesIn('![a](b "c', 'd") [e](f)')).toEqual([1, 2]);
  });

  test("may be in blocks of every kind", () => {
    expect(linesIn("> - a", ">   [b](c)", "", "[d](e)", "a :f{}", "===")).toEqual([2, 4, 5]);
    expect(linesIn("| a |", "| [b](c) |", "|---|", "| ![d](e) |", "| :f[g] |")).toEqual([2, 4, 5]);
    expect(linesIn("[a]: b", "[c]:", "d", "[a] [c]")).toEqual([4, 4]);
  });

  test("have the line that they are written on, whatever stands between them", () => {
    // Each of them says on which line it is: in its target or in its attribute block.
    const pieces: ((line: number) => string)[] = [
      (line) => `[a](${line})`,
      (line) => `![a](${line} "b\nc")`,
      (line) => `<line:${line}>`,
      (line) => `:a{line=${line}}`,
      (line) => `[a\n](\n${line}\n)`,
      (line) => `:a[*b*\nc]{line=${line}}`,
      () => "`a\n\\`",
      () => "<b\nc='\n'>",
      () => "a  ",
      () => "**b** \\\n",
      () => "[a\nb]",
    ];
    const lineEndsIn = (part: string) => part.split("\n").length - 1;
    let text = "a";
    let line = 1;
    for (let index = 0; index < 3000; index++) {
      const between = index % 97 === 0 ? "\n\n" : index % 5 === 0 ? "\n" : " ";
      line += lineEndsIn(between);
      const piece = pieces[((index * index + 7 * index) % 31) % pieces.length]?.(line) ?? "";
      line += lineEndsIn(piece);
      text += between + piece;
    }
    const starts = [...startsIn(readBody(text, 1, () => {}))];
    expect(starts.length).toBeGreaterThan(1500);
    for (const inline of starts) expect(lineOf.get(inline)).toBe(lineWrittenIn(inline));
  });
});

function lineWrittenIn(inline: Inline): number {
  if (inline.type === "directive") return Number(inline.attrs?.["line"]);
  if (inline.type !== "link" && inline.type !== "image") return Number.NaN;
  return Number(inline.target.replace("line:", ""));
}
