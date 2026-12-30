import { describe, expect, test } from "bun:test";
import { readBody } from "../../src/body.ts";
import githubExamples from "../commonmark/gfm.json" with { type: "json" };
import commonMarkExamples from "../commonmark/spec.json" with { type: "json" };
import { toHtml, withoutLooseness } from "./html.ts";

// `spec.json` has the examples of the CommonMark specification 0.31.2, by John
// MacFarlane. `gfm.json` has those on tables, task list items and struck text
// of the GitHub Flavored Markdown specification 0.29. Both are under CC BY-SA 4.0.

interface Example {
  markdown: string;
  html: string;
  example: number;
  section: string;
}

function testExamples(name: string, examples: readonly Example[]): void {
  for (const section of new Set(examples.map((one) => one.section))) {
    describe(`${name}, ${section}`, () => {
      for (const { example, markdown, html } of examples.filter((one) => one.section === section)) {
        test(`example ${example} is read as ${name} reads it`, () => {
          const blocks = readBody(markdown, 1, () => {});
          expect(withoutLooseness(toHtml(blocks))).toBe(withoutLooseness(html));
        });
      }
    });
  }
}

testExamples("CommonMark", commonMarkExamples);
testExamples("GitHub Flavored Markdown", githubExamples);

test("there are 652 examples of CommonMark, and 12 of GitHub Flavored Markdown", () => {
  expect(commonMarkExamples).toHaveLength(652);
  expect(githubExamples).toHaveLength(12);
});
