import { describe, expect, test } from "bun:test";
import { allBlocks, partsOf } from "../src/parts.ts";
import { passagesIn } from "../src/file/passages.ts";
import type { Block, Inline } from "../src/index.ts";
import { lineOf } from "../src/source.ts";

describe("the blocks of a tree", () => {
  test("they come in the order of the text, each before the blocks in it", () => {
    const rule = (line: number): Block => ({ type: "rule", line });
    const list: Block = {
      type: "list",
      line: 2,
      ordered: false,
      items: [[rule(2), rule(3)], [], [rule(5)]],
    };
    const quote: Block = { type: "quote", line: 1, children: [list, rule(6)] };
    const note: Block = { type: "directive", line: 7, name: "note", children: [rule(8)] };
    expect(allBlocks([quote, note, rule(9)]).map(({ type, line }) => `${line} ${type}`)).toEqual([
      "1 quote",
      "2 list",
      "2 rule",
      "3 rule",
      "5 rule",
      "6 rule",
      "7 directive",
      "8 rule",
      "9 rule",
    ]);
  });

  test("no nesting is too deep", () => {
    let blocks: Block[] = [];
    for (let depth = 0; depth < 100_000; depth++)
      blocks = [{ type: "quote", line: 1, children: blocks }];
    expect(allBlocks(blocks)).toHaveLength(100_000);
  });
});

describe("the lines of links, images and inline directives", () => {
  const link = (): Inline => ({ type: "link", target: "a", content: [] });
  const image = (): Inline => ({ type: "image", target: "a", alt: "" });
  const mark = (content: Inline[]): Inline => ({ type: "directive", name: "mark", content });
  const linesIn = (blocks: Block[]) => {
    const { links, directives, elements } = partsOf(blocks);
    const lines = (parts: { line: number }[]) => parts.map(({ line }) => line);
    return { links: lines(links), directives: lines(directives), elements: lines(elements) };
  };

  test("each has the line on which it starts itself", () => {
    const [first, second, outer] = [link(), image(), mark([link()])];
    lineOf.set(first, 6).set(second, 7).set(outer, 8);
    const content = [first, { type: "softbreak" } as const, second, outer];
    expect(linesIn([{ type: "paragraph", line: 5, content }])).toEqual({
      links: [6, 7, 5],
      directives: [8],
      elements: [8],
    });
  });

  test("one whose line nobody has put down has that of the block or the row", () => {
    const content = [link(), { type: "hardbreak" } as const, mark([image()])];
    const row = (line: number) => ({ line, cells: [content] });
    const blocks: Block[] = [
      { type: "paragraph", line: 5, content },
      { type: "table", line: 9, align: ["none"], head: [row(9)], rows: [row(11)] },
    ];
    expect(linesIn(blocks)).toEqual({
      links: [5, 5, 9, 9, 11, 11],
      directives: [5, 9, 11],
      elements: [5, 9, 9, 11, 11],
    });
  });
});

describe("the search for passages", () => {
  /** What `passagesIn` has to give, found the slow way. */
  const oneByOne = (text: string, passages: string[]) =>
    new Set(passages.filter((each) => text.includes(each)));

  test("it finds each passage that the text has, also one inside another", () => {
    const passages = ["he", "she", "his", "hers", "ushers", "usher s", "s", "x", ""];
    expect(passagesIn("ushers", passages)).toEqual(
      new Set(["he", "she", "hers", "ushers", "s", ""]),
    );
    expect(passagesIn("", passages)).toEqual(new Set([""]));
    expect(passagesIn("ushers", [])).toEqual(new Set());
  });

  test("it finds what a search for one after another finds", () => {
    // Words of two letters, so that they start and end alike in many ways.
    const word = (number: number, length: number) =>
      Array.from({ length }, (_, bit) => ((number >> bit) & 1 ? "a" : "b")).join("");
    const passages = Array.from({ length: 254 }, (_, i) => word(i, 1 + (i % 7)));
    for (let seed = 0; seed < 200; seed++) {
      const text = word(seed * 2654435761, 24);
      expect(passagesIn(text, passages)).toEqual(oneByOne(text, passages));
    }
  });
});
