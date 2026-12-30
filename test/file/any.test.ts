import { describe, expect, test } from "bun:test";
import { read } from "../../src/index.ts";

/** Pieces of files, right ones and wrong ones, that a test puts together by chance. */
const PIECES = [
  "%PMD-0.1\n",
  "%PMD:meta\n",
  "%PMD:body\n",
  "%PMD:style\n",
  "%PMD:asset a text/plain utf8\n",
  "%PMD:asset a text/plain base64\nQUI=\n",
  "%PMD:asset \n",
  "%PMD:layout\nversion 1\npage 1 1 1\n",
  "%PMD:form\n",
  "%PMD:comments\n",
  "%PMD:signature x\n",
  "%PMD:end\n",
  "%PMD:other\n",
  "title: a\n",
  "date: 2026-02-30\n",
  "a: yes\n",
  "\n",
  "\r\n",
  "\r",
  "\u{FEFF}",
  "\u{200B}",
  "\u{0}",
  "\u{D800}",
  "😀",
  "# A {#a lang=en}\n",
  "text ",
  "  \n",
  "\\\n",
  "[a](#a) ",
  "[a][b] ",
  "[b]: #a\n",
  "![a](asset:a) ",
  ":page{of=a} ",
  ":field{name=a} ",
  ":choice{name=a value=yes} ",
  ":mark[a]{#a} ",
  "*",
  "`",
  "<b>",
  "> ",
  "- ",
  "1. ",
  "    ",
  "```\n",
  "::: table {header-columns=1}\n",
  ":: column {name=a type=number}\n",
  "| a | < |\n",
  "|--|--|\n",
  '| 1 | ^ | {#a name=b for=a is="sum(above)"}\n',
  '::: comment {#a at=1 quote="a" by=b}\n',
  ":: comment {re=a by=b}\n",
  ":::\n",
  "---\n",
  "===\n",
];

/** Numbers that look like chance and are the same in every run (a generator of Lehmer's kind). */
function numbers(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
}

describe("whatever a file holds", () => {
  test("it is read without an exception, and each error is on one of its lines", () => {
    for (let seed = 1; seed <= 3000; seed++) {
      const next = numbers(seed);
      const pieces = Array.from({ length: 1 + next(40) }, () => PIECES[next(PIECES.length)] ?? "");
      const source = (seed % 2 ? "%PMD-0.1\n%PMD:meta\n%PMD:body\n" : "") + pieces.join("");
      const { problems, document } = read(source);
      const lines = source.split("\n").length;
      const places = problems.map(({ line }) => line);
      expect(places.filter((line) => !(line >= 1 && line <= lines))).toEqual([]);
      expect(places).toEqual(places.toSorted((a, b) => a - b));
      expect(JSON.parse(JSON.stringify(document ?? {}))).toEqual(document ?? {});
    }
  });

  test("any bytes are read without an exception", () => {
    for (let seed = 1; seed <= 1000; seed++) {
      const next = numbers(seed);
      const bytes = Uint8Array.from({ length: next(200) }, () => next(256));
      expect(read(bytes).problems.length).toBeGreaterThan(0);
    }
  });
});
