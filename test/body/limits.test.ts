import { describe, expect, test } from "bun:test";
import type { Block, Inline } from "../../src/tree.ts";
import { blocksOf, directive, inlinesOf, paragraph, problemsOf, soft } from "./trees.ts";

// The limits of section 5.

/** How deep quotes, list items and directives nest, and what the innermost holds. */
function innermost(blocks: readonly Block[]): { depth: number; blocks: readonly Block[] } {
  const last = blocks.at(-1);
  const inside =
    last?.type === "list"
      ? last.items.at(-1)
      : last?.type === "quote" || last?.type === "directive"
        ? last.children
        : undefined;
  if (inside === undefined) return { depth: 0, blocks };
  const { depth, blocks: innerBlocks } = innermost(inside);
  return { depth: depth + 1, blocks: innerBlocks };
}

/** How deep inlines nest that hold inlines, and what the innermost holds. */
function innermostInline(content: readonly Inline[]): {
  depth: number;
  content: readonly Inline[];
} {
  const inner = content.find((inline) => "content" in inline);
  if (inner === undefined || !("content" in inner)) return { depth: 0, content };
  const { depth, content: innerContent } = innermostInline(inner.content);
  return { depth: depth + 1, content: innerContent };
}

describe("quotes, list items and directives", () => {
  test("nest 32 deep", () => {
    for (const mark of ["> ", "- ", "1. ", "> - "]) {
      const line = mark.repeat(mark === "> - " ? 16 : 32) + "a";
      expect(innermost(blocksOf(line)), mark).toEqual({ depth: 32, blocks: [paragraph(1, "a")] });
      expect(problemsOf(line), mark).toEqual([]);
    }
    const directives = Array.from({ length: 32 }, () => "::: a");
    expect(innermost(blocksOf(...directives)).depth).toBe(32);
  });

  test("nest no deeper: the next mark is text, and an error", () => {
    expect(innermost(blocksOf("> ".repeat(33) + "a"))).toEqual({
      depth: 32,
      blocks: [paragraph(1, "> a")],
    });
    expect(innermost(blocksOf("> ".repeat(32) + "- a"))).toEqual({
      depth: 32,
      blocks: [paragraph(1, "- a")],
    });
    expect(problemsOf("> ".repeat(40) + "a")).toEqual(["1 too-deep"]);
    expect(problemsOf("- ".repeat(33) + "a")).toEqual(["1 too-deep"]);
  });

  test("are each an error once for a paragraph that has such marks", () => {
    const quotes = "> ".repeat(32);
    const lines = [`${quotes}> a`, `${quotes}> b`, quotes, `${quotes}a`, `${quotes}- b`];
    expect(problemsOf(...lines)).toEqual(["1 too-deep", "5 too-deep"]);
    expect(innermost(blocksOf(...lines)).blocks).toEqual([
      paragraph(1, "> a", soft, "> b"),
      paragraph(4, "a", soft, "- b"),
    ]);
  });

  test("that are directives and too deep have a closing line that is text and no error", () => {
    const lines = [
      ...Array.from({ length: 34 }, () => "::: a"),
      "b",
      ...Array.from({ length: 34 }, () => ":::"),
    ];
    const blocks = blocksOf(...lines, "c");
    expect(innermost(blocks.slice(0, 1))).toEqual({
      depth: 32,
      blocks: [paragraph(33, "::: a", soft, "::: a", soft, "b", soft, ":::", soft, ":::")],
    });
    expect(blocks.slice(1)).toEqual([paragraph(70, "c")]);
    expect(problemsOf(...lines)).toEqual(["33 too-deep"]);
  });

  test("that are directives and too deep are no row of a table above them", () => {
    const quotes = "> ".repeat(32);
    const lines = [`${quotes}| a |`, `${quotes}|---|`, `${quotes}::: b`, `${quotes}:::`];
    expect(problemsOf(...lines)).toEqual(["3 too-deep"]);
    expect(innermost(blocksOf(...lines)).blocks.at(-1)).toEqual(paragraph(3, "::: b", soft, ":::"));
  });

  test("may hold other blocks at the greatest depth, a leaf directive too", () => {
    const quotes = "> ".repeat(32);
    const lines = [`${quotes}# a`, `${quotes}:: b`, `${quotes}***`];
    expect(innermost(blocksOf(...lines)).blocks).toEqual([
      { type: "heading", line: 1, level: 1, content: [{ type: "text", text: "a" }] },
      directive(2, "b"),
      { type: "rule", line: 3 },
    ]);
    expect(problemsOf(...lines)).toEqual([]);
  });
});

describe("emphasis, struck text, links and inline directives", () => {
  test("nest 32 deep, and deeper marks are text", () => {
    const within32 = (text: string): string => ":a[".repeat(31) + text + "]".repeat(31);
    for (const [written, text] of [
      ["*b*", "*b*"],
      ["__b__", "__b__"],
      ["~~b~~", "~~b~~"],
      ["[b](c\\* 'd')", "[b](c\\* 'd')"],
      ["<bc:d>", "<bc:d>"],
      [":b[c]{#d}", ":b[c]{#d}"],
      [":b[]{#d}", ":b[]{#d}"],
    ] as const) {
      const deepest = innermostInline(inlinesOf(within32(written)));
      expect(deepest.depth, written).toBe(32);
      const tooDeep = innermostInline(inlinesOf(within32(`:a[${written}]`)));
      expect(tooDeep, written).toEqual({ depth: 32, content: [{ type: "text", text }] });
    }
  });

  test("do not count if they are directives with no brackets, which hold nothing", () => {
    const within = (depth: number, text: string): string =>
      JSON.stringify(inlinesOf(":a[".repeat(depth) + text + "]".repeat(depth)));
    // At the greatest depth they are what they are anywhere else.
    expect(within(32, "b :c{#d} e")).toContain(JSON.stringify(inlinesOf("b :c{#d} e")));
    // In marks that are too deep they are between the text that those are.
    expect(within(40, ":c{#d}")).toContain(JSON.stringify(inlinesOf(":c{#d}")).slice(1, -1));
  });

  test("leave what is in marks that are too deep as inlines of what is around them", () => {
    const deep = ":a[".repeat(32) + "*b `c`*" + "]".repeat(32);
    expect(innermostInline(inlinesOf(deep)).content).toEqual([
      { type: "text", text: "*b " },
      { type: "code", text: "c" },
      { type: "text", text: "*" },
    ]);
  });

  test("are no error if they are too deep", () => {
    expect(problemsOf(":a[".repeat(40) + "b" + "]".repeat(40))).toEqual([]);
  });

  test("name no definition where they are too deep", () => {
    const [open, close] = [":a[".repeat(32), "]".repeat(32)];
    expect(problemsOf(`${open}[b]${close}`, "", "[b]: c")).toEqual(["3 unused-definition"]);
    expect(problemsOf(`${open}![b]${close}`, "", "[b]: asset:c")).toEqual([]);
  });

  test("are counted from the outside, and next to each other they do not add up", () => {
    const content = inlinesOf("*a* ".repeat(40) + "b");
    expect(content).toHaveLength(80);
    const nested = "*a **b ".repeat(20) + "c" + "** d* e".repeat(20);
    expect(innermostInline(inlinesOf(nested)).depth).toBe(32);
  });
});

describe("a table with many columns and many short rows", () => {
  test("gets 200,000 empty cells at most, and then ends", () => {
    // Each short row lacks 1,000 cells.
    const columns = 1001;
    const lines = ["|" + "a|".repeat(columns), "|" + "-|".repeat(columns)];
    const [table, ...others] = blocksOf(...lines, ...Array.from({ length: 300 }, () => "b"));
    expect(table?.type === "table" && table.rows.length).toBe(200);
    expect(others.map((block) => [block.type, block.line])).toEqual([["paragraph", 203]]);
  });
});
