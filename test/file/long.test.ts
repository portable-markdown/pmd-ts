import { expect, test } from "bun:test";
import { readBody } from "../../src/body.ts";
import { partsOf } from "../../src/parts.ts";
import { checkTargets } from "../../src/file/targets.ts";
import { read } from "../../src/index.ts";
import { fileWith, utf8 } from "./files.ts";

const MANY = 100_000;

/** How long one of the files below may take. Something that grows with its square takes far longer. */
const LIMIT = 3000;

function many(line: (index: number) => string): string {
  return Array.from({ length: MANY }, (_, index) => line(index)).join("");
}

/** A comment on the first block of the body. */
function comment(quote: string): string {
  return `:: comment {at=1 quote="${quote}" by=a}\n`;
}

const FILES: Record<string, () => string | Uint8Array> = {
  "meta entries": () => fileWith({ meta: many((i) => `key${i}: value\n`) }),
  "meta lines that are no entries": () => fileWith({ meta: many(() => "\n") }),
  "spaces in one value": () => fileWith({ meta: `title: a${" ".repeat(MANY * 10)}b\n` }),
  "parts of one language tag": () => fileWith({ meta: `lang: en${"-a".repeat(MANY)}-\n` }),
  "lines that end with CR LF": () => fileWith({ meta: many((i) => `key${i}: value\r\n`) }),
  "lines before bytes that are not UTF-8": () =>
    new Uint8Array([...utf8(fileWith({ meta: many(() => "key: value\n") })), 0xff]),
  "unknown sections": () => fileWith({ after: many(() => "%PMD:unknown\n") }),
  "repeated sections": () => fileWith({ after: many(() => "%PMD:meta\n") }),
  assets: () => fileWith({ after: many((i) => `%PMD:asset a${i} a/b utf8\ntext\n`) }),
  "assets with one id": () => fileWith({ after: many(() => "%PMD:asset a a/b base64\n*\n") }),
  "lines of base64": () =>
    fileWith({ after: `%PMD:asset a a/b base64\n${many(() => `${"QUJD".repeat(19)}\n`)}` }),
  "digits in the first line": () => `%PMD-${"1".repeat(MANY * 10)}\n`,
  "form fields and entries": () =>
    fileWith({
      body: many((i) => `:field{name=a${i}}\n`),
      after: `%PMD:form\n${many((i) => `a${i}: text\n`)}`,
    }),
  "choices of one group": () => fileWith({ body: many((i) => `:choice{name=a value=${i}}\n`) }),
  "headings with one id": () => fileWith({ body: many(() => "# {#a}\n") }),
  "comments that quote one long paragraph": () =>
    fileWith({
      body: many(() => "ab "),
      after: `\n%PMD:comments\n${many((i) => comment(`ab ab ${i}`))}`,
    }),
  "comments that quote one long table": () =>
    fileWith({
      body: `| a |\n|--|\n${many((i) => `| ${i} |\n`)}`,
      after: `%PMD:comments\n${many((i) => comment(`${i}`))}`,
    }),
  "characters in a quote that nearly fits": () =>
    fileWith({
      body: "a".repeat(MANY * 5),
      after: `\n%PMD:comments\n${comment(`${"a".repeat(MANY * 2)}b`)}`,
    }),
  "replies to one comment": () =>
    fileWith({
      after: `%PMD:comments\n:: comment {#a by=a}\n${many(() => ":: comment {re=a by=b}\n")}`,
    }),
};

test("many links and images can name one long target", () => {
  const body = `${many(() => "[a] ![a]\n")}\n[a]: ${"b".repeat(MANY * 5)}\n`;
  const { links } = partsOf(readBody(body, 1, () => {}));
  let errors = 0;
  const start = performance.now();
  checkTargets(links, new Set(), new Set(), () => errors++);
  expect(performance.now() - start).toBeLessThan(LIMIT);
  expect(errors).toBe(2 * MANY);
});

test.each(Object.keys(FILES))("many %s take no longer than a file of that length may", (name) => {
  const source = FILES[name]?.() ?? "";
  const start = performance.now();
  read(source).bytes("a");
  expect(performance.now() - start).toBeLessThan(LIMIT);
});
