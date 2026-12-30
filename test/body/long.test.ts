import { describe, expect, test } from "bun:test";
import { readBody } from "../../src/body.ts";

// Time grows with the length of the text and no faster. These are the texts
// that a reader takes far longer for if it looks for the same thing again from
// every place, or goes back over what it has read.

const MANY = 100_000;

/** How long one of the texts may take. Something that grows with its square takes far longer. */
const LIMIT = 3000;

function many(part: string, times = MANY): string {
  return part.repeat(times);
}

/** Runs of backticks of every length, so that none closes another. */
function runsOfEveryLength(): string {
  let text = "";
  for (let length = 1; text.length < MANY; length++) text += `${"`".repeat(length)}a`;
  return text;
}

const TEXTS: Record<string, () => string> = {
  "opening brackets": () => many("["),
  "opening brackets of images": () => many("!["),
  "closing brackets": () => many("]"),
  "links in links": () => many("[") + "a" + many("](b)"),
  "brackets in brackets around a name": () => `${many("[")}a${many("]")}\n\n[a]: b`,
  "brackets in brackets around text": () => `${many("[")}b${many("]")}\n\n[a]: b`,
  "links with no end": () => many("[a]("),
  "links with parentheses that do not close": () => many("[a](b()"),
  "links with escaped parentheses": () => many("[a](\\("),
  "links with targets that do not end": () => many("[a](<b"),
  "links with titles that do not end": () => many('[a](b "'),
  "names that do not end": () => many("[a]["),
  "names of 990 characters": () => many(`[${many("a", 990)}]`, MANY / 1000) + "\n\n[b]: c",
  "asterisks that open": () => many("*a "),
  "asterisks that close": () => many("a* "),
  "one long run on each side": () => `${many("*")}a${many("*")}`,
  "runs of two marks that cross": () => many("*a _b ") + many("c* d_ "),
  "runs that the rule of three keeps apart": () => many("a**b*c "),
  "runs of one tilde and of two": () => many("~a~~b "),
  "runs of three marks in words": () => many("a*~_b"),
  "runs of backticks of every length": runsOfEveryLength,
  "backticks with none that closes them": () => many("`` ` "),
  "less-than signs": () => many("<"),
  "comments that do not end": () => `a${many("<!--", 5 * MANY)}`,
  "instructions that do not end": () => `a${many("<?", 5 * MANY)}`,
  "tags that do not end": () => `a${many('<b c="')}`,
  "tags on one line": () => `a${many('<b c="d">', 5 * MANY)}`,
  "comments on one line": () => `a${many("<!---->", 5 * MANY)}`,
  "links on one line": () => many("[a](b)", 5 * MANY),
  "inline directives on one line": () => many(":a{}", 5 * MANY),
  ampersands: () => many("&"),
  "numbers of characters that do not end": () => many("&#1"),
  "attribute blocks that do not end": () => many(':a{b="'),
  "attribute blocks in the content of directives": () => many(":a[]{"),
  "inline directives in each other": () => many(":a[") + many("]"),
  "one attribute block with many keys": () => {
    const keys = Array.from({ length: MANY }, (_, index) => `a${index}=b`);
    return `:a{${keys.join(" ")}`;
  },
  "quotes in each other": () => many("> "),
  "list items in each other": () => many("- "),
  "directives in each other": () => many("::: a\n") + many(":::\n"),
  "list items": () => many("- a\n"),
  "lists of one item": () => many("- a\n* b\n"),
  "blank lines in a list item in 30 others": () => `${many("- ", 30)}a\n${many("\n")}b`,
  "lines that go on with a paragraph in 30 quotes": () => `${many("> ", 30)}a\n${many("b\n")}`,
  "lines of one paragraph": () => many("a\n"),
  "headings over lines": () => many("a\n=\n"),
  "hyphens before a letter": () => `${many("- ")}a`,
  "braces in a heading": () => `# ${many("{a ")}`,
  "hashes at the end of a heading": () => `# a${many(" #")}`,
  "code blocks": () => many("```\n"),
  "indented lines and blank ones": () => many("    a\n\n"),
  "spaces in a line": () => `a${many(" ")}b`,
  "spaces before a line": () => `${many(" ")}a`,
  pipes: () => many("|"),
  "delimiter rows": () => many("|-|\n"),
  "delimiter rows with other numbers of cells": () => many("|a|b|\n|-|-|-|\n"),
  "header rows": () => `${many("|a|\n")}|-|\n`,
  "rows of a table": () => `|a|\n|-|\n${many("|b|\n")}`,
  "columns of a table": () => `${many("|a")}|\n${many("|-")}|\n${many("|b")}|\n`,
  "columns and short rows of a table": () => `${many("|a")}|\n${many("|-")}|\n${many("b\n")}`,
  "attribute blocks after pipes": () => many('|{a="'),
  definitions: () =>
    Array.from({ length: MANY }, (_, index) => `[a${index}]: b\n`).join("") + "\n[a1]",
  "definitions of one name": () => many("[a]: b\n"),
  "definitions over lines that would make headings": () => many("[a]: b\n=\n"),
  "definitions with titles that do not end": () => many("[a]: b\n'\n"),
  "links that name one definition": () => `${many("[a]")}\n\n[a]: b`,
  "blocks of HTML": () => many("<b>\n\n"),
};

describe("a long text is read in time that grows with its length", () => {
  for (const [name, make] of Object.entries(TEXTS)) {
    test(name, () => {
      const text = make();
      const start = performance.now();
      readBody(text, 1, () => {});
      expect(performance.now() - start).toBeLessThan(LIMIT);
    });
  }
});
