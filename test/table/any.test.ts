import { describe, expect, test } from "bun:test";
import { readBody } from "../../src/body.ts";
import { readFormula } from "../../src/formula.ts";
import type { Problem } from "../../src/problem.ts";
import { readTables } from "../../src/table.ts";

/** Numbers that look like chance and are the same in every run (a generator of Lehmer's kind). */
function numbers(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
}

const FORMULA_PARTS = [
  ..."()+-*/,.@ _09zé\t".split(""),
  "a",
  "b",
  "a@r",
  "0.5",
  "999999999999999999",
  "sum(above)",
  "count(above)",
  "min(above)",
  "max(above)",
  "abs(",
  "round(",
  ", 2)",
];

const CELLS = [
  "",
  "0",
  "1",
  "-2",
  "4.50",
  "-0.05",
  "x",
  "<",
  "^",
  "\\<",
  "2026-12-30",
  "`1`",
  "1 ",
];

const ATTRIBUTES = [
  "name=a",
  "name=b",
  "name=r",
  "name=A",
  "type=number",
  "type=number",
  "type=date",
  "type=x",
  "decimals=2",
  "decimals=10",
  "unit=EUR",
  "for=a",
  "for=b",
  'for="a b"',
  'for=" "',
  "header-columns=1",
  "header-columns=9",
  "#id",
  ".class",
  "__proto__=a",
];

type Next = (below: number) => number;

function some(parts: readonly string[], most: number, next: Next): string[] {
  return Array.from({ length: next(most + 1) }, () => parts[next(parts.length)] ?? "");
}

function formula(next: Next): string {
  return some(FORMULA_PARTS, 7, next).join("");
}

function attributes(next: Next): string {
  const is = next(2) ? [`is="${formula(next)}"`] : [];
  // An attribute that is there twice is an error of the block, so each is taken once.
  return `{${[...new Set([...some(ATTRIBUTES, 4, next), ...is])].join(" ")}}`;
}

function row(next: Next): string {
  const cells = [0, 1].map(() => CELLS[next(CELLS.length)] ?? "");
  return `| ${cells.join(" | ")} |${next(2) ? ` ${attributes(next)}` : ""}\n`;
}

/** A `table` directive of two columns, in which anything may be wrong. */
function tableText(next: Next): string {
  const rows = (most: number): string =>
    Array.from({ length: next(most) }, () => row(next)).join("");
  const columns = Array.from({ length: next(4) }, () => `:: column ${attributes(next)}\n`);
  const open = next(8) ? `::: table ${attributes(next)}\n` : "::: note\n";
  return `${open}${columns.join("")}\n| a | b |\n${rows(3)}|--|--|\n${rows(8)}${next(3) ? "" : "\ntext\n"}:::\n`;
}

describe("whatever is written", () => {
  test("in a formula, it is read or there is one sentence on what is wrong with it", () => {
    let formulas = 0;
    for (let seed = 1; seed <= 20_000; seed++) {
      const read = readFormula(formula(numbers(seed)));
      if ("problem" in read) expect(read.problem).toMatch(/^[A-Z`][^\n]*\.$/);
      else formulas++;
    }
    expect(formulas).toBeGreaterThan(1000);
  });

  test("in a table, each error is on one of its lines", () => {
    const codes = new Set<string>();
    for (let seed = 1; seed <= 5000; seed++) {
      const text = tableText(numbers(seed));
      const problems: Problem[] = [];
      const report = (line: number, code: Problem["code"], message: string): void => {
        problems.push({ line, code, message });
      };
      readTables(readBody(text, 1, report), report);
      const lines = text.split("\n").length;
      expect(problems.filter(({ line }) => !(line >= 1 && line <= lines))).toEqual([]);
      for (const { code } of problems) codes.add(code);
    }
    for (const code of ["bad-table", "bad-column", "bad-cell", "bad-formula", "wrong-value"]) {
      expect(codes).toContain(code);
    }
  });
});
