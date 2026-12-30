import { expect, test } from "bun:test";
import { read, textOf } from "../../src/index.ts";

const README = await Bun.file(`${import.meta.dir}/../../README.md`).text();

/** The text of the first code block of the README in a language. */
function example(language: string): string {
  const start = README.indexOf(`\`\`\`${language}\n`) + `\`\`\`${language}\n`.length;
  return README.slice(start, README.indexOf("\n```\n", start));
}

test("the example of the README prints what the README says", () => {
  const printed: string[] = [];
  const [first = "", ...code] = example("ts").split("\n");
  expect(first).toBe('import { read, textOf } from "@portable-markdown/reader";');
  const run = new Function("read", "textOf", "console", code.join("\n"));
  run(read, textOf, { log: (line: string) => printed.push(line) });
  expect(printed.join("\n")).toBe(example("text"));
});

test("the part of a tree in the README is what `read` gives for the example", () => {
  const code = example("ts");
  const source = code.slice(code.indexOf("`") + 1, code.indexOf("`;"));
  const paragraph = read(source).document?.body[1];
  expect(JSON.parse(example("json"))).toEqual(paragraph);
});
