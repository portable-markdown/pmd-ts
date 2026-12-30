import { expect, test } from "bun:test";
import { readBody } from "../../src/body.ts";
import { readTables } from "../../src/table.ts";

const MANY = 100_000;

/** How long one of the texts below may take. Something that grows with its square takes far longer. */
const LIMIT = 3000;

function many(text: (index: number) => string, count = MANY): string {
  return Array.from({ length: count }, (_, index) => text(index)).join("");
}

/** A `table` directive with these lines before its rows, a header for so many columns, and rows. */
function table(lines: string, columns: number, rows: string): string {
  return `::: table\n${lines}\n|${"a|".repeat(columns)}\n|${"--|".repeat(columns)}\n${rows}:::\n`;
}

const NUMBERS = ":: column {name=a type=number}\n";

/** A formula of 255 bytes, the most that one can have. */
const LONG_FORMULA = `${"a+".repeat(127)}a`;

/** A formula whose value is brought to lowest terms at every step, with long numbers. */
const FRACTIONS = `${"a/b+".repeat(63)}1`;

/** What is tried with many of a kind, and how many errors there are in it. */
const TEXTS: Record<string, { text: () => string; errors: number }> = {
  "rows with a long formula for each": {
    text: () =>
      table(
        `${NUMBERS}:: column {type=number is="${LONG_FORMULA}"}\n`,
        2,
        "|1|128|\n".repeat(MANY / 2),
      ),
    errors: 0,
  },
  "rows in one formula that sums them again and again": {
    text: () =>
      table(
        NUMBERS,
        1,
        `${"|1|\n".repeat(MANY)}|${23 * MANY}| {for=a is="${"sum(above)+".repeat(22)}sum(above)"}\n`,
      ),
    errors: 0,
  },
  "rows with a formula that sums those above": {
    text: () => table(NUMBERS, 1, '|0| {for=a is="sum(above)"}\n'.repeat(MANY)),
    errors: 0,
  },
  "rows with a name that the next one reads": {
    text: () =>
      table(
        NUMBERS,
        1,
        `|1| {name=r0}\n${many((i) => `|1| {name=r${i + 1} for=a is=r${i}}\n`, MANY - 1)}`,
      ),
    errors: 0,
  },
  "`column` lines and as many rows, with no column for the lines": {
    text: () => table(":: column {type=number is=1}\n".repeat(MANY), 1, "|1|\n".repeat(MANY)),
    errors: 1,
  },
  "columns with a formula, and a row that names them all": {
    text: () =>
      table(
        many((i) => `:: column {name=c${i} type=number is=1}\n`),
        MANY,
        `|${"1|".repeat(MANY)}\n|${"1|".repeat(MANY)} {is="sum(above)" for="${many((i) => (i ? ` c${i}` : "c0"))}"}\n`,
      ),
    errors: 0,
  },
  "names in one `for`, all of one column": {
    text: () => table(NUMBERS, 1, `|1| {is=1 for="${"a ".repeat(MANY)}a"}\n`),
    errors: 1,
  },
  "names in one `for` that no column has": {
    text: () => table(NUMBERS, 1, `|1| {is=1 for="${many((i) => `b${i} `)}a"}\n`),
    errors: MANY,
  },
  "`table` directives in one another, and tables in the last": {
    text: () => {
      const tables = many(() => "|a|\n|--|\n|1| {is=1}\n\n", MANY / 10);
      return `${"::: table\n".repeat(32)}${tables}${":::\n".repeat(32)}`;
    },
    errors: 31 + MANY / 10,
  },
  "rows that join the cell above": {
    text: () => table("", 1, `|a|\n${"|^|\n".repeat(MANY)}`),
    errors: 0,
  },
  "cells that join the one before": {
    text: () => table("", MANY, `|a|${"<|".repeat(MANY - 1)}\n`),
    errors: 0,
  },
  "cells whose places are no rectangle": {
    text: () => table("", 2, "|a|<|\n|^|b|\n".repeat(MANY)),
    errors: MANY,
  },
  "digits in one cell": {
    text: () => table(NUMBERS, 1, `|${"1".repeat(MANY * 10)}|\n`),
    errors: 1,
  },
  tables: {
    text: () => many(() => `${table(NUMBERS, 1, '|1|\n|1| {for=a is="sum(above)"}\n')}\n`),
    errors: 0,
  },
};

for (const [name, { text, errors }] of Object.entries(TEXTS)) {
  test(`many ${name} take no longer than a text of that length may`, () => {
    const source = text();
    let found = 0;
    const report = (): void => {
      found += 1;
    };
    const start = performance.now();
    readTables(readBody(source, 1, report), report);
    expect(performance.now() - start).toBeLessThan(LIMIT);
    expect(found).toBe(errors);
  });
}

test("a formula that has to find lowest terms at every step takes as long for each cell", () => {
  // The slowest formula that a search with random parts found.
  const numbers = "|699163451593537698|678714388174719534|";
  const lines = `${NUMBERS}:: column {name=b type=number}\n:: column {type=number is="${FRACTIONS}"}\n`;
  const errors: string[] = [];
  const start = performance.now();
  readTables(
    readBody(table(lines, 3, `${numbers}66|\n`.repeat(MANY / 10)), 1, () => {}),
    (_, code) => errors.push(code),
  );
  expect(performance.now() - start).toBeLessThan(LIMIT);
  expect(errors).toEqual([]);
});
