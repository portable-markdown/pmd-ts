import { describe, expect, test } from "bun:test";
import { readBody } from "../../src/body.ts";
import { lineOf } from "../../src/source.ts";
import type { Block, Inline } from "../../src/tree.ts";

// Whatever the text is, the reader gives a tree, and the tree keeps to its shape.

/** Parts that mean something, so that texts put together from them do too. */
const PARTS = [
  ...["a", "B", "1", " ", "  ", "    ", "\t", "\n", "\n\n", "é", "字", "\u{1F600}"],
  ...["*", "**", "_", "~", "~~", "`", "```", "\\", "&", "&amp;", "&#32;", "<", ">", "!", "="],
  ...["[", "]", "(", ")", "[a]", "[a]: ", "(b)", '"', "'", "{", "}", "{#a}", "{.b c=d}", "#", "# "],
  ...[":", "::", ":::", ":: a", "::: a\n", ":::\n", ":a[", ":a{", "- ", "+ ", "1. ", "2) ", "> "],
  ...["[ ] ", "[x] ", "|", "|a|", "|-|", "|:-:|", "---", "-", "<b>", "</div>", "<!--", "-->"],
  ...["%PMD:", "\\|", "\0", "\r", "\u{feff}", "\u{ad}", "\u{d83d}", "\u{de00}", "__proto__="],
];

/** Numbers that look random and are the same each time. */
function* numbers(seed: number): Generator<number, never> {
  let state = seed;
  for (;;) {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    yield state >>> 8;
  }
}

function makeText(random: Generator<number, never>, length: number): string {
  let text = "";
  for (let part = 0; part < length; part++) {
    text += PARTS[random.next().value % PARTS.length] ?? "";
  }
  return text;
}

function checkBlocks(blocks: readonly Block[], firstLine: number, lastLine: number): void {
  let line = firstLine;
  for (const block of blocks) {
    // Blocks stand in the order of their lines, inside of what holds them.
    expect(block.line >= line && block.line <= lastLine).toBe(true);
    line = block.line;
    switch (block.type) {
      case "heading":
      case "paragraph":
        checkInlines(block.content, line, lastLine);
        break;
      case "quote":
      case "directive":
        checkBlocks(block.children, line, lastLine);
        break;
      case "list":
        for (const item of block.items) checkBlocks(item, line, lastLine);
        if (block.ticked !== undefined) expect(block.ticked).toHaveLength(block.items.length);
        break;
      case "table":
        expect(block.head.length).toBeGreaterThan(0);
        for (const row of [...block.head, ...block.rows]) {
          expect(row.cells).toHaveLength(block.align.length);
          for (const cell of row.cells) {
            if (Array.isArray(cell)) checkInlines(cell, row.line, row.line);
          }
        }
        break;
    }
  }
}

/** Checks some inlines from `firstLine` on, and gives the line of the last that has one. */
function checkInlines(content: readonly Inline[], firstLine: number, lastLine: number): number {
  let line = firstLine;
  for (const [index, inline] of content.entries()) {
    if (inline.type === "text") {
      expect(inline.text).not.toBe("");
      expect(content[index + 1]?.type).not.toBe("text");
    }
    if (["link", "image", "directive"].includes(inline.type)) {
      const start = lineOf.get(inline) ?? 0;
      expect(start >= line && start <= lastLine).toBe(true);
      line = start;
    }
    if ("content" in inline) line = checkInlines(inline.content, line, lastLine);
  }
  return line;
}

describe("any text", () => {
  test("gives a tree with no empty text, no two texts in a row, and all in order", () => {
    const random = numbers(1);
    for (let round = 0; round < 3000; round++) {
      const text = makeText(random, 1 + (round % 60));
      const lines = text.split("\n").length;
      const problems: number[] = [];
      const blocks = readBody(text, 1, (line) => problems.push(line));
      checkBlocks(blocks, 1, lines);
      expect(problems.every((line) => line >= 1 && line <= lines)).toBe(true);
    }
  });

  test("gives the same tree again, with every line moved by where the text starts", () => {
    const random = numbers(2);
    for (let round = 0; round < 300; round++) {
      const text = makeText(random, 40);
      const first = JSON.stringify(readBody(text, 1, () => {}));
      const moved = JSON.stringify(readBody(text, 1001, () => {}));
      const back = moved.replace(
        /"line":(\d+)/g,
        (_, line: string) => `"line":${Number(line) - 1000}`,
      );
      expect(back).toBe(first);
    }
  });
});
