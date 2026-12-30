import { describe, expect, test } from "bun:test";
import { readFormula, valueOf, type Surroundings, type Value } from "../../src/formula.ts";

/** The value of a formula, as a fraction in lowest terms or as what it has in place of one. */
function valueIn(formula: string, surroundings: Partial<Surroundings> = {}): string {
  const read = readFormula(formula);
  if ("problem" in read) return read.problem;
  return written(
    valueOf(read, {
      cell: () => "none",
      above: () => ({ units: [], decimals: 0 }),
      ...surroundings,
    }),
  );
}

function written(value: Value): string {
  if (typeof value === "string") return value;
  let [a, b] = [value.numerator, value.denominator];
  while (b !== 0n) [a, b] = [b, a % b];
  const divisor = a < 0n ? -a : a;
  const [numerator, denominator] = [value.numerator / divisor, value.denominator / divisor];
  return denominator === 1n ? `${numerator}` : `${numerator}/${denominator}`;
}

function canBeRead(formula: string): boolean {
  return !("problem" in readFormula(formula));
}

/** The cells that a formula names. */
function cellsIn(formula: string): unknown {
  const read = readFormula(formula);
  return "problem" in read ? read.problem : read.cells;
}

const nines = "9".repeat(18);

describe("the grammar of formulas", () => {
  test("has numbers, cells, functions and brackets", () => {
    const formulas = [
      "1",
      "007",
      "1.50",
      "0.0",
      "qty",
      "qty_2",
      "net@subtotal",
      "sum(above)",
      "count(above)",
      "min(above)",
      "max(above)",
      "abs(qty)",
      "round(qty, 2)",
      "(qty)",
      "((1))",
      "-qty",
      "--1",
      "2 - -1",
      "2 * -qty",
      "-(1 + 2)",
      "1 + 2 - 3 * 4 / 5",
      "abs(round(sum(above) / count(above), 2) - net@total)",
    ];
    for (const formula of formulas) expect(canBeRead(formula), formula).toBe(true);
  });

  test("has nothing else", () => {
    const formulas = [
      "",
      " ",
      "+1",
      "1 +",
      "* 2",
      "1 + + 2",
      "1 2",
      "2qty",
      "qty 2",
      "2(3)",
      "(1",
      "1)",
      "()",
      "1,5",
      ".5",
      "5.",
      "1.2.3",
      "1e3",
      "Qty",
      "_qty",
      "qtyA",
      "net-",
      "@total",
      "net@",
      "net@total@net",
      "net@2",
      "sum",
      "sum()",
      "sum(net)",
      "sum(above, 2)",
      "sum(above + 1)",
      "sum((above))",
      "abs()",
      "abs(1, 2)",
      "round(1)",
      "round(1,)",
      "round(1, 10)",
      "round(1, 02)",
      "round(1, -1)",
      "round(1, n)",
      "average(above)",
      "SUM(above)",
      "1 % 2",
      "2 ^ 2",
      "1 = 1",
      "a.b",
      "10\u{A0}+ 1",
      "\u{662}",
      "1 \u{2212} 1",
      "1 \u{D7} 2",
    ];
    // `sum` with no bracket after it is a name, which a column may have.
    for (const formula of formulas) expect(canBeRead(formula), formula).toBe(formula === "sum");
  });

  test("lets spaces stand between the parts of a formula", () => {
    expect(valueIn("1+2*3")).toBe("7");
    expect(valueIn("1   +   2 * 3")).toBe("7");
    expect(valueIn("round ( 7 / 2 , 0 )")).toBe("4");
    expect(canBeRead("sum ( above )")).toBe(true);
    expect(cellsIn("net @ total")).toEqual([{ name: "net", row: "total" }]);
  });

  test("lets no space stand inside a number or a name", () => {
    for (const formula of ["1 000", "1 .5", "1. 5", "q ty", "sub total"]) {
      expect(canBeRead(formula), formula).toBe(false);
    }
  });

  test("lets no other whitespace stand anywhere", () => {
    for (const formula of ["1\t+ 1", "1 +\n1", "\t1"]) {
      expect(canBeRead(formula), formula).toBe(false);
    }
  });

  test("takes the name of a function for a cell where no bracket follows", () => {
    expect(cellsIn("sum * 2 + above")).toEqual([{ name: "sum" }, { name: "above" }]);
  });

  test("says which cells a formula names, each once", () => {
    expect(cellsIn("qty * price + qty - net@total * net")).toEqual([
      { name: "qty" },
      { name: "price" },
      { name: "net", row: "total" },
      { name: "net" },
    ]);
  });
});

describe("the messages about a formula", () => {
  test("say where it cannot be read, and what has to be there", () => {
    expect(valueIn("qty *")).toBe(
      "The formula `qty *` ends, where a number, a cell, a function or an opening bracket has to be.",
    );
    expect(valueIn("qty 2 + 3")).toBe(
      "The formula `qty 2 + 3` has `2 + 3` from its character 5 on, where an operator or the end has to be.",
    );
    expect(valueIn("(qty")).toBe("The formula `(qty` ends, where a closing bracket has to be.");
  });

  test("say how a function is written", () => {
    expect(valueIn("sum(net)")).toBe("`sum` takes `above` and nothing else: `sum(above)`.");
    expect(valueIn("round(net, 12)")).toBe(
      "`round` takes the number of decimals as one digit: `round(net, 2)`.",
    );
    expect(valueIn("average(above)")).toBe(
      "A formula has the functions `sum`, `count`, `min`, `max`, `abs` and `round`, and no `average`.",
    );
  });
});

describe("the limits of a formula", () => {
  test("it is at most 255 bytes long", () => {
    const longest = `1${" + 1".repeat(63)}  `;
    expect(longest).toHaveLength(255);
    expect(valueIn(longest)).toBe("64");
    expect(valueIn(`${longest} `)).toBe("A formula is at most 255 bytes long.");
  });

  test("its brackets and minus signs nest at most 32 deep", () => {
    const tooDeep = "The brackets and minus signs of a formula nest at most 32 deep.";
    expect(valueIn(`${"(".repeat(32)}1${")".repeat(32)}`)).toBe("1");
    expect(valueIn(`${"(".repeat(33)}1${")".repeat(33)}`)).toBe(tooDeep);
    expect(valueIn(`${"-".repeat(32)}1`)).toBe("1");
    expect(valueIn(`${"-".repeat(33)}1`)).toBe(tooDeep);
    expect(valueIn(`${"-(".repeat(16)}1${")".repeat(16)}`)).toBe("1");
    expect(valueIn(`-${"-(".repeat(16)}1${")".repeat(16)}`)).toBe(tooDeep);
  });

  test("the brackets of a function are brackets", () => {
    const inBrackets = (depth: number, formula: string): string =>
      `${"(".repeat(depth)}${formula}${")".repeat(depth)}`;
    for (const formula of ["abs(1)", "round(1, 0)", "count(above)"]) {
      expect(canBeRead(inBrackets(31, formula)), formula).toBe(true);
      expect(canBeRead(inBrackets(32, formula)), formula).toBe(false);
    }
  });

  test("brackets side by side and minus signs between two terms do not nest", () => {
    expect(valueIn(Array<string>(40).fill("(1)").join("-"))).toBe("-38");
    expect(valueIn(Array<string>(40).fill("-1").join("*"))).toBe("1");
  });

  test("a number in it has at most 18 digits", () => {
    const tooLong = "A number in a formula has at most 18 digits.";
    expect(valueIn(nines)).toBe(nines);
    expect(valueIn(`${nines}9`)).toBe(tooLong);
    expect(valueIn("0.12345678901234567")).toBe("12345678901234567/100000000000000000");
    expect(valueIn("0.123456789012345678")).toBe(tooLong);
    // Zeros are digits too, wherever they stand.
    expect(valueIn(`${"0".repeat(17)}1`)).toBe("1");
    expect(valueIn(`${"0".repeat(18)}1`)).toBe(tooLong);
  });
});

describe("the value of a formula", () => {
  test("is exact", () => {
    expect(valueIn("1 / 3 * 3")).toBe("1");
    expect(valueIn("0.1 + 0.2")).toBe("3/10");
    expect(valueIn("1 / 3 + 1 / 6")).toBe("1/2");
    expect(valueIn("2 / 4")).toBe("1/2");
  });

  test("takes multiplication and division before addition and subtraction", () => {
    expect(valueIn("1 + 2 * 3")).toBe("7");
    expect(valueIn("(1 + 2) * 3")).toBe("9");
    expect(valueIn("8 - 6 / 2")).toBe("5");
  });

  test("takes operators of one kind from left to right", () => {
    expect(valueIn("8 - 4 - 2")).toBe("2");
    expect(valueIn("8 / 4 / 2")).toBe("1");
    expect(valueIn("8 / 4 * 2")).toBe("4");
  });

  test("takes a minus sign before a factor with that factor", () => {
    expect(valueIn("-2 * 3")).toBe("-6");
    expect(valueIn("2 * -3")).toBe("-6");
    expect(valueIn("-2 - -3")).toBe("1");
    expect(valueIn("--2")).toBe("2");
    expect(valueIn("1 / -4")).toBe("-1/4");
  });

  test("has the functions `abs` and `round`", () => {
    expect(valueIn("abs(-2.5)")).toBe("5/2");
    expect(valueIn("abs(2.5)")).toBe("5/2");
    expect(valueIn("round(2 / 3, 2)")).toBe("67/100");
    expect(valueIn("round(1234.5, 0)")).toBe("1235");
    expect(valueIn("round(0.0000000005, 9)")).toBe("1/1000000000");
  });

  test("rounds half way between two numbers away from zero", () => {
    expect(valueIn("round(0.125, 2)")).toBe("13/100");
    expect(valueIn("round(-0.125, 2)")).toBe("-13/100");
    expect(valueIn("round(0.1249, 2)")).toBe("3/25");
    expect(valueIn("round(-0.1249, 2)")).toBe("-3/25");
    expect(valueIn("round(0.5, 0) + round(1.5, 0) + round(2.5, 0)")).toBe("6");
  });

  test("rounds to nothing without a sign", () => {
    expect(valueIn("round(-0.4, 0)")).toBe("0");
    expect(valueIn("1 / round(-0.4, 0)")).toBe("none");
  });

  test("is none where it divides by zero", () => {
    expect(valueIn("1 / 0")).toBe("none");
    expect(valueIn("0 / 0")).toBe("none");
    expect(valueIn("1 / (2 - 2) * 0")).toBe("none");
    expect(valueIn("round(1 / 0.0, 2)")).toBe("none");
    expect(valueIn("0 / 5")).toBe("0");
  });

  test("is none where it reads an empty cell, whatever is done with it", () => {
    for (const formula of ["qty", "0 * qty", "-qty", "abs(qty)", "round(qty, 2)", "1 + qty * 2"]) {
      expect(valueIn(formula), formula).toBe("none");
    }
  });

  test("is unknown where it reads a cell that holds no number", () => {
    const cell = (): Value => "unknown";
    for (const formula of ["qty", "0 * qty", "qty / 0", "-abs(qty)", "round(1 / qty, 2)"]) {
      expect(valueIn(formula, { cell }), formula).toBe("unknown");
    }
  });
});

describe("the functions of `above`", () => {
  const above = (...units: bigint[]): Partial<Surroundings> => ({
    above: () => ({ units, decimals: 2 }),
  });

  test("add the cells, count them, and find the least and the greatest", () => {
    const cells = above(450n, -1800n, 12n);
    expect(valueIn("sum(above)", cells)).toBe("-669/50");
    expect(valueIn("count(above)", cells)).toBe("3");
    expect(valueIn("min(above)", cells)).toBe("-18");
    expect(valueIn("max(above)", cells)).toBe("9/2");
  });

  test("find nothing where there are no cells, and a sum and a count of zero", () => {
    expect(valueIn("sum(above)", above())).toBe("0");
    expect(valueIn("count(above)", above())).toBe("0");
    expect(valueIn("min(above)", above())).toBe("none");
    expect(valueIn("max(above)", above())).toBe("none");
    expect(valueIn("sum(above) / count(above)", above())).toBe("none");
  });

  test("are unknown where one of the cells holds no number", () => {
    for (const name of ["sum", "count", "min", "max"]) {
      expect(valueIn(`${name}(above)`, { above: () => "unknown" })).toBe("unknown");
    }
  });
});

describe("the limits of a value", () => {
  test("its numerator is below 10^18", () => {
    expect(valueIn(`${nines} + 0`)).toBe(nines);
    expect(valueIn(`${nines} + 1`)).toBe("too-large");
    expect(valueIn(`-${nines} - 0`)).toBe(`-${nines}`);
    expect(valueIn(`-${nines} - 1`)).toBe("too-large");
    expect(valueIn("999999999 * 1000000001")).toBe(nines);
    expect(valueIn("1000000000 * 1000000000")).toBe("too-large");
  });

  test("its denominator is below 10^18", () => {
    expect(valueIn(`1 / ${nines}`)).toBe(`1/${nines}`);
    expect(valueIn(`1 / ${nines} / 1`)).toBe(`1/${nines}`);
    expect(valueIn(`1 / ${nines} / 2`)).toBe("too-large");
    expect(valueIn("0.000000001 * 0.00000001")).toBe("1/100000000000000000");
    expect(valueIn("0.000000001 * 0.000000001")).toBe("too-large");
  });

  test("they are those of the value in lowest terms", () => {
    expect(valueIn(`${nines} * 2 / 2`)).toBe("too-large");
    expect(valueIn(`${nines} * (2 / 2)`)).toBe(nines);
    expect(valueIn(`${nines} / 3 * 3`)).toBe(nines);
    expect(valueIn("0.000000001 * 5 * 0.00000001 * 2")).toBe("1/10000000000000000");
    expect(valueIn(`(${nines} / 7) * (7 / ${nines})`)).toBe("1");
  });

  test("they hold in the middle of a formula too", () => {
    expect(valueIn(`${nines} + 1 - 1`)).toBe("too-large");
    expect(valueIn(`0 * (${nines} + 1)`)).toBe("too-large");
    expect(valueIn(`abs(-${nines} - 1) * 0`)).toBe("too-large");
    expect(valueIn(`-(${nines} + 1)`)).toBe("too-large");
  });

  test("they hold for the sum of cells as a whole", () => {
    const most = 10n ** 18n - 1n;
    const above = (...units: bigint[]): Partial<Surroundings> => ({
      above: () => ({ units, decimals: 0 }),
    });
    expect(valueIn("sum(above)", above(most, 1n))).toBe("too-large");
    expect(valueIn("sum(above)", above(most, 1n, -1n))).toBe(nines);
    expect(valueIn("max(above) - min(above)", above(most, -1n))).toBe("too-large");
  });

  test("they are met whatever else has no value", () => {
    expect(valueIn(`qty + ${nines} * 10`)).toBe("too-large");
    expect(valueIn(`${nines} * 10 + qty`)).toBe("too-large");
    expect(valueIn(`${nines} * 10 / 0`)).toBe("too-large");
    const cell = (): Value => "unknown";
    expect(valueIn(`qty + ${nines} * 10`, { cell })).toBe("too-large");
    expect(valueIn(`${nines} * 10 + qty`, { cell })).toBe("too-large");
  });

  test("they hold for what `round` gives as for any other value", () => {
    expect(valueIn("round(9999999999999999.99, 2)")).toBe("999999999999999999/100");
    expect(valueIn("round(9999999999999999.99, 1)")).toBe("10000000000000000");
    expect(valueIn("round(99999999999999999.5, 0)")).toBe("100000000000000000");
    expect(valueIn(`round(${nines}, 0)`)).toBe(nines);
    // 142857142857142856.857142857 has a numerator of 27 digits.
    expect(valueIn("999999999999999998 / 7")).toBe("999999999999999998/7");
    expect(valueIn("round(999999999999999998 / 7, 9)")).toBe("too-large");
    expect(valueIn("round(999999999999999998 / 7, 0)")).toBe("142857142857142857");
  });

  test("the digits of what `round` gives are not counted", () => {
    expect(valueIn("round(12345678901234567, 2)")).toBe("12345678901234567");
    expect(valueIn(`round(${nines}, 1)`)).toBe(nines);
    expect(valueIn(`round(-${nines}, 9)`)).toBe(`-${nines}`);
    expect(valueIn("round(1000000000, 9) * 2")).toBe("2000000000");
  });
});
