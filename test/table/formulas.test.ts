import { describe, expect, test } from "bun:test";
import { directiveOf, errorsIn, problemsOf, type RowText } from "./build.ts";

const item = { name: "item" };
const qty = { name: "qty", type: "number" };
const price = { name: "price", type: "number", decimals: "2" };
const net = { name: "net", type: "number", decimals: "2" };

const nines = "9".repeat(18);

/** The errors in a table with the columns `item`, `qty` and `net`, whose rows start on line 7. */
function errorsInRows(...rows: RowText[]): string[] {
  return errorsIn({ columns: [item, qty, net], rows });
}

/** The errors in a table with one column of numbers without decimals, whose rows start on line 5. */
function errorsInNumbers(...rows: RowText[]): string[] {
  return errorsIn({ columns: [{ name: "n", type: "number" }], rows });
}

/** A row with a formula for the column `n`. */
function total(cell: string, is: string, name?: string): RowText {
  return [cell, name === undefined ? { for: "n", is } : { for: "n", is, name }];
}

test("the example of section 3.5 has no error, and each wrong number in it is one", () => {
  const rows = (subtotal: string, vat: string, sum: string): RowText[] => [
    "Paper, A4 | 12 | 4.50 | 54.00",
    "Toner | 20 | 61.90 | 1238.00",
    [`Subtotal | | | ${subtotal}`, { name: "subtotal", for: "net", is: "sum(above)" }],
    [`VAT 22% | | | ${vat}`, { name: "vat", for: "net", is: "round(subtotal * 0.22, 2)" }],
    [`Total | | | ${sum}`, { for: "net", is: "subtotal + vat" }],
  ];
  const columns = [item, qty, price, { ...net, unit: "EUR", is: "qty * price" }];
  expect(errorsIn({ columns, rows: rows("1292.00", "284.24", "1576.24") })).toEqual([]);
  // A formula reads the numbers as the cells hold them, so each is checked by itself.
  expect(errorsIn({ columns, rows: rows("1300.00", "286.00", "1586.00") })).toEqual([
    "10 wrong-value",
  ]);
  expect(errorsIn({ columns, rows: rows("1292.00", "284.25", "1576.25") })).toEqual([
    "11 wrong-value",
  ]);
});

describe("the formula of a column", () => {
  const columns = [item, qty, { ...net, is: "qty * 1.5" }];

  test("is about its cell in every row below the delimiter row", () => {
    expect(errorsIn({ columns, rows: ["a | 1 | 1.50", "b | 3 | 4.50"] })).toEqual([]);
    expect(errorsIn({ columns, rows: ["a | 1 | 1.60", "b | 3 | 4.60"] })).toEqual([
      "7 wrong-value",
      "8 wrong-value",
    ]);
  });

  test("is about no header row", () => {
    expect(errorsIn({ columns, head: ["a | 1 | 9.00", "b | 1 | 9.00"], rows: [] })).toEqual([]);
  });

  test("is not about a row that has a formula of its own, whatever column that one is for", () => {
    const row: RowText = ["Total | 4 | 0.00", { for: "qty", is: "sum(above)" }];
    expect(errorsIn({ columns, rows: ["a | 1 | 1.50", "b | 3 | 4.50", row] })).toEqual([]);
  });

  test("is about a row that has a name and no formula", () => {
    expect(errorsIn({ columns, rows: [["a | 1 | 1.60", { name: "first" }]] })).toEqual([
      "7 wrong-value",
    ]);
  });

  test("is not about a place that joins another cell", () => {
    expect(errorsIn({ columns, rows: ["a | 1 | <"] })).toEqual([]);
    expect(errorsIn({ columns, rows: ["a | 1 | 1.50", "b | 2 | ^"] })).toEqual([]);
  });

  test("can read the cell of any row by `column@row`", () => {
    const share = [qty, { ...net, is: "qty / qty@all * 100" }];
    const rows: RowText[] = ["1 | 25.00", "3 | 75.00", ["4 | 100.00", { name: "all" }]];
    expect(errorsIn({ columns: share, rows })).toEqual([]);
  });

  test("has no `above`", () => {
    for (const is of ["sum(above)", "qty / count(above)"]) {
      expect(errorsIn({ columns: [qty, { ...net, is }], rows: ["1 | "] }), is).toEqual([
        "3 bad-formula",
      ]);
    }
  });

  test("can be the cell itself, which is always right", () => {
    expect(errorsIn({ columns: [{ ...net, is: "net" }], rows: ["1.00", ""] })).toEqual([]);
  });

  test("is checked where the table has no rows, too", () => {
    expect(errorsIn({ columns: [{ ...net, is: "price * 2" }], head: ["Net"], rows: [] })).toEqual([
      "2 bad-formula",
    ]);
  });
});

describe("the formula of a row", () => {
  test("is about the cells in the columns that `for` names", () => {
    const row = (cells: string, columns: string): RowText => [
      `Total | ${cells}`,
      { for: columns, is: "sum(above)" },
    ];
    expect(errorsInRows("a | 1 | 1.50", "b | 2 | 2.50", row("3 | 4.00", "qty net"))).toEqual([]);
    expect(errorsInRows("a | 1 | 1.50", "b | 2 | 2.50", row("4 | 5.00", "net qty"))).toEqual([
      "9 wrong-value",
      "9 wrong-value",
    ]);
    expect(errorsInRows("a | 1 | 1.50", "b | 2 | 2.50", row("4 | 4.00", "net"))).toEqual([]);
  });

  test("is about a cell that is empty, too", () => {
    expect(errorsInNumbers("1", total("", "sum(above)"))).toEqual(["6 wrong-value"]);
  });

  test("has `for` with it, and `for` has a formula with it", () => {
    expect(errorsInNumbers(["1", { is: "1" }])).toEqual(["5 bad-formula"]);
    expect(errorsInNumbers(["1", { for: "n" }])).toEqual(["5 bad-formula"]);
  });

  test("names each column in `for` once, with one space between two", () => {
    for (const columns of ["", " net", "net ", "qty  net", "net net", "qty net qty", "qty,net"]) {
      const errors = errorsInRows(["a | 1 | 1.00", { for: columns, is: "1" }]);
      expect(errors, columns).toEqual(["7 bad-formula"]);
    }
  });

  test("has one error in `for` for its spaces, and one for each wrong name", () => {
    const errorsWith = (columns: string): number =>
      errorsInRows(["a | 1 | 1.00", { for: columns, is: "1" }]).length;
    expect(errorsWith("   ")).toBe(1);
    expect(errorsWith("  qty   net ")).toBe(1);
    expect(errorsWith("net net net")).toBe(1);
    expect(errorsWith("gross gross gross")).toBe(1);
    expect(errorsWith("item item")).toBe(1);
    expect(errorsWith("gross tax item")).toBe(3);
  });

  test("is for columns of numbers that the table has", () => {
    expect(errorsInRows(["a | 1 | 1.00", { for: "item", is: "1" }])).toEqual(["7 bad-formula"]);
    expect(errorsInRows(["a | 1 | 1.00", { for: "gross", is: "1" }])).toEqual(["7 bad-formula"]);
    expect(errorsInRows(["a | 1 | 2.00", { for: "gross net", is: "1" }])).toEqual([
      "7 bad-formula",
      "7 wrong-value",
    ]);
  });

  test("is for cells of its own, and none that is joined to another", () => {
    expect(errorsInRows(["a | 1 | <", { for: "net", is: "1" }])).toEqual(["7 bad-formula"]);
    expect(errorsInRows("a | 1 | 1.00", ["b | 2 | ^", { for: "net", is: "1" }])).toEqual([
      "8 bad-formula",
    ]);
    // A cell that takes several places is one of its own.
    expect(errorsInRows(["a | 1 | <", { for: "qty", is: "1" }])).toEqual([]);
  });

  test("is one of its own also if it is an error, so that no other formula is about the row", () => {
    const columns = [{ name: "n", type: "number", is: "1" }];
    for (const attrs of [
      { for: "n" },
      { is: "7" },
      { for: "n", is: "7 +" },
      { for: "n", is: "x" },
    ]) {
      expect(errorsIn({ columns, rows: ["1", ["7", attrs]] })).toEqual(["6 bad-formula"]);
    }
  });

  test("ends the cells of `above` also if it is an error", () => {
    for (const attrs of [
      { for: "n" },
      { is: "7" },
      { for: "n", is: "7 +" },
      { for: "n", is: "x" },
    ]) {
      const rows: RowText[] = ["1", ["7", attrs], "2", total("2", "sum(above)")];
      expect(errorsInNumbers(...rows)).toEqual(["6 bad-formula"]);
    }
  });

  test("is only in a table with `column` lines", () => {
    expect(errorsIn({ rows: [["1", { for: "n", is: "1" }]] })).toEqual(["4 bad-formula"]);
    expect(errorsIn({ rows: ["1", ["1", { is: "1" }]] })).toEqual(["5 bad-formula"]);
  });
});

test("a header row has no name and no formula", () => {
  for (const attrs of [
    { name: "a" },
    { is: "1" },
    { for: "n" },
    { name: "a", for: "n", is: "1" },
  ]) {
    const columns = [{ name: "n", type: "number" }];
    expect(errorsIn({ columns, head: [["N", attrs]], rows: ["1"] })).toEqual(["3 bad-table"]);
    expect(errorsIn({ head: [["N", attrs]], rows: ["1"] })).toEqual(["2 bad-table"]);
  }
  expect(errorsIn({ head: [["N", { lang: "en" }]], rows: ["1"] })).toEqual([]);
});

describe("the name of a row", () => {
  test("is written as that of a column is", () => {
    for (const name of ["a", "sub_total", "q3"]) {
      expect(errorsInNumbers(["1", { name }]), name).toEqual([]);
    }
    for (const name of ["", "Total", "sub-total", "3q", "_a"]) {
      expect(errorsInNumbers(["1", { name }]), name).toEqual(["5 bad-table"]);
    }
  });

  test("is that of one row only, and of no column", () => {
    expect(errorsInNumbers(["1", { name: "a" }], ["1", { name: "b" }])).toEqual([]);
    expect(errorsInNumbers(["1", { name: "a" }], ["1", { name: "a" }])).toEqual(["6 bad-table"]);
    expect(errorsInNumbers(["1", { name: "n" }])).toEqual(["5 bad-table"]);
  });

  test("is held to the same rules in a table with no `column` lines", () => {
    const rows: RowText[] = [
      ["1", { name: "a" }],
      ["1", { name: "a" }],
      ["1", { name: "A" }],
    ];
    expect(errorsIn({ rows })).toEqual(["5 bad-table", "6 bad-table"]);
  });
});

describe("a cell that a formula names", () => {
  test("is in the row that is checked, in the formula of a column", () => {
    const columns = [qty, price, { ...net, is: "qty * price" }];
    expect(errorsIn({ columns, rows: ["2 | 1.25 | 2.50", "3 | 1.25 | 3.75"] })).toEqual([]);
  });

  test("is in the column that is checked, in the formula of a row", () => {
    const rows: RowText[] = [
      ["a | 1 | 1.50", { name: "first" }],
      ["b | 2 | 2.50", { name: "second" }],
      ["c | 3 | 4.00", { for: "qty net", is: "first + second" }],
    ];
    expect(errorsInRows(...rows)).toEqual([]);
  });

  test("is in the column and the row that `column@row` says, in both", () => {
    expect(
      errorsInRows(
        ["a | 3 | 1.50", { name: "first" }],
        ["b | 2 | 4.50", { for: "net", is: "qty@first * net@first" }],
      ),
    ).toEqual([]);
  });

  test("can be in a row below", () => {
    expect(errorsInNumbers(total("5", "last"), ["5", { name: "last" }])).toEqual([]);
  });

  test("is one that the table has", () => {
    const rows = (is: string): RowText[] => [
      ["a | 1 | 1.00", { name: "first" }],
      ["b | 2 | 2.00", { for: "net", is }],
    ];
    // `qty` is a column, and in the formula of a row a name alone is that of a row.
    for (const is of ["qty", "third", "gross@first", "qty@third", "gross@third", "first@qty"]) {
      expect(errorsInRows(...rows(is)), is).toEqual(["8 bad-formula"]);
    }
    const columns = (is: string) => [qty, { ...net, is }];
    for (const is of ["price", "qty@first", "first"]) {
      expect(errorsIn({ columns: columns(is), rows: ["1 | 1.00"] }), is).toEqual(["3 bad-formula"]);
    }
  });

  test("is in a column of numbers", () => {
    const day = { name: "day", type: "date" };
    for (const name of ["item", "day"]) {
      const columns = [item, day, { ...net, is: name }];
      expect(errorsIn({ columns, rows: ["a | | 1.00"] }), name).toEqual(["4 bad-formula"]);
    }
    expect(
      errorsInRows(
        ["a | 1 | 1.00", { name: "first" }],
        ["b | 1 | 1.00", { for: "net", is: "item@first" }],
      ),
    ).toEqual(["8 bad-formula"]);
  });

  test("is an empty cell if the place joins another", () => {
    const columns = [item, qty, { ...net, is: "qty * 2" }];
    expect(errorsIn({ columns, rows: ["a | < | "] })).toEqual([]);
    expect(errorsIn({ columns, rows: ["a | < | 2.00"] })).toEqual(["7 wrong-value"]);
  });

  test("that is missing is said once, however many rows the formula is about", () => {
    const columns = [{ ...net, is: "price * price + tax" }];
    expect(errorsIn({ columns, rows: ["1.00", "2.00", "3.00"] })).toEqual([
      "2 bad-formula",
      "2 bad-formula",
    ]);
  });
});

describe("the cells of `above`", () => {
  test("go back to the first row below the delimiter row", () => {
    expect(errorsInNumbers("1", "2", "3", total("6", "sum(above)"))).toEqual([]);
  });

  test("go back to the row after the nearest one that has a formula", () => {
    const rows = [
      "1",
      "2",
      total("3", "sum(above)"),
      "4",
      "5",
      total("9", "sum(above)"),
      total("0", "sum(above)"),
      total("0", "count(above)"),
    ];
    expect(errorsInNumbers(...rows)).toEqual([]);
  });

  test("end at a row with a formula, though it is for another column", () => {
    const rows: RowText[] = [
      "a | 1 | 1.00",
      ["b | 1 | 2.00", { for: "qty", is: "sum(above)" }],
      "c | 4 | 4.00",
      ["d | 1 | 4.00", { for: "net", is: "sum(above)" }],
    ];
    expect(errorsInRows(...rows)).toEqual([]);
  });

  test("do not end at a row with a name only", () => {
    expect(errorsInNumbers("1", ["2", { name: "a" }], "3", total("6", "sum(above)"))).toEqual([]);
  });

  test("are those that are not empty", () => {
    expect(errorsInNumbers("1", "", "5", total("2", "count(above)"))).toEqual([]);
    expect(errorsInNumbers("1", "", "5", total("1", "min(above)"))).toEqual([]);
    expect(
      errorsInRows("a | 1 | 2.00", "b | 1 | <", ["c | 1 | 2.00", { for: "net", is: "max(above)" }]),
    ).toEqual([]);
  });

  test("give no least and no greatest where there are none", () => {
    expect(errorsInNumbers(total("", "min(above)"), total("", "max(above)"))).toEqual([]);
    expect(errorsInNumbers("", total("0", "max(above)"))).toEqual(["6 wrong-value"]);
    expect(errorsInNumbers("", total("0", "sum(above)"), total("0", "count(above)"))).toEqual([]);
  });
});

describe("the number in a cell", () => {
  const withFormula = (decimals: string, is: string, cell: string): string[] =>
    errorsIn({ columns: [{ type: "number", decimals, is }], rows: [cell] });

  test("is the value rounded once, at the end, to the decimals of the column", () => {
    expect(withFormula("2", "0.125", "0.13")).toEqual([]);
    expect(withFormula("2", "-0.125", "-0.13")).toEqual([]);
    expect(withFormula("2", "0.125", "0.12")).toEqual(["5 wrong-value"]);
    expect(withFormula("0", "1 / 3 * 3", "1")).toEqual([]);
    expect(withFormula("2", "2 / 3", "0.67")).toEqual([]);
    expect(withFormula("0", "0.4 + 0.4", "1")).toEqual([]);
    expect(withFormula("0", "round(0.4, 0) + round(0.4, 0)", "0")).toEqual([]);
    expect(withFormula("2", "0.004", "0.00")).toEqual([]);
    expect(withFormula("2", "-0.004", "0.00")).toEqual([]);
  });

  test("is not there if the formula has no value", () => {
    expect(withFormula("2", "1 / 0", "")).toEqual([]);
    expect(withFormula("2", "1 / 0", "0.00")).toEqual(["5 wrong-value"]);
    expect(withFormula("2", "1", "")).toEqual(["5 wrong-value"]);
  });

  test("that is written wrongly is one error, and what the formulas give that read it is not known", () => {
    const columns = [{ name: "n", type: "number", decimals: "2" }];
    const rows: RowText[] = [
      "1,238.00",
      ["1.00", { for: "n", is: "sum(above)", name: "all" }],
      ["9.00", { for: "n", is: "all" }],
    ];
    expect(errorsIn({ columns, rows })).toEqual(["5 bad-cell", "7 wrong-value"]);
    expect(withFormula("2", "1", "1")).toEqual(["5 bad-cell"]);
  });
});

describe("a number that is too large", () => {
  const withFormula = (is: string, cell: string, decimals = "0"): string[] =>
    errorsIn({ columns: [{ type: "number", decimals, is }], rows: [cell] });

  test("is an error of the formula, in the row where it meets it", () => {
    expect(withFormula(nines, nines)).toEqual([]);
    expect(withFormula(`${nines} + 1`, "0")).toEqual(["5 bad-formula"]);
    const columns = [
      { ...qty, name: "a" },
      { ...qty, is: "a * 10" },
    ];
    expect(errorsIn({ columns, rows: ["1 | 10", `${nines} | 0`, "2 | 20"] })).toEqual([
      "7 bad-formula",
    ]);
  });

  test("can be in the middle of the formula", () => {
    expect(withFormula(`${nines} * 10 / 10`, nines)).toEqual(["5 bad-formula"]);
    expect(withFormula(`${nines} * 10 / 0`, "")).toEqual(["5 bad-formula"]);
  });

  test("is an error of its own beside a cell that is written wrongly", () => {
    expect(withFormula(`${nines} * 10`, "1,0")).toEqual(["5 bad-cell", "5 bad-formula"]);
    expect(withFormula(nines, "1,0")).toEqual(["5 bad-cell"]);
  });

  test("can be a result that has too many digits with the decimals of the column", () => {
    expect(withFormula("9999999999999999.99", "9999999999999999.99", "2")).toEqual([]);
    expect(withFormula("9999999999999999.99 + 0.01", "0.00", "2")).toEqual(["5 bad-formula"]);
    expect(withFormula("10000000000000000", "0.00", "2")).toEqual(["5 bad-formula"]);
    expect(withFormula("10000000000000000", "10000000000000000")).toEqual([]);
  });

  test("is not one that is rounded in the formula, if the column has fewer decimals", () => {
    const large = "12345678901234567";
    expect(withFormula(`round(${large}, 2)`, large)).toEqual([]);
    expect(withFormula(`round(${large}, 2)`, `${large}.0`, "1")).toEqual([]);
    // With two decimals it has 19 digits, and no cell can hold it.
    expect(withFormula(`round(${large}, 2)`, "0.00", "2")).toEqual(["5 bad-formula"]);
    expect(withFormula(`-round(${large}, 2)`, "0.00", "2")).toEqual(["5 bad-formula"]);
  });

  test("can be the sum of numbers that are not", () => {
    expect(errorsInNumbers(nines, "1", "-1", total(nines, "sum(above)"))).toEqual([]);
    expect(errorsInNumbers(nines, "1", total("0", "sum(above)"))).toEqual(["7 bad-formula"]);
  });
});

describe("a name that is wrong is the one error", () => {
  const rows: RowText[] = [
    ["a | 2 | 1.50 | 3.00", { name: "first" }],
    ["b | 3 | 2.00 | 6.00", { name: "second" }],
    ["c | 5 | | 9.00", { for: "qty net", is: "first + second" }],
  ];
  const columns = [item, qty, price, { ...net, is: "qty * price" }];

  test("though a formula names the column that should have it", () => {
    expect(errorsIn({ columns, rows })).toEqual([]);
    for (const name of ["Price", "unit-price", "", "item", "qty"]) {
      const changed = columns.map((column) => (column === price ? { ...price, name } : column));
      expect(errorsIn({ columns: changed, rows }), name).toEqual(["4 bad-column"]);
    }
  });

  test("though a `for` names the column that should have it", () => {
    const changed = columns.map((column) => (column === qty ? { ...qty, name: "Qty" } : column));
    expect(errorsIn({ columns: changed, rows })).toEqual(["3 bad-column"]);
  });

  test("though a formula names the row that should have it", () => {
    for (const name of ["Second", "", "first", "net"]) {
      const changed = rows.map((row, at): RowText => (at === 1 ? [`${row[0]}`, { name }] : row));
      expect(errorsIn({ columns, rows: changed }), name).toEqual(["9 bad-table"]);
    }
  });

  test("but a name that is right as it is written, and that nothing has, is an error of its own", () => {
    const changed = columns.map((column) => (column === price ? { ...price, name: "p" } : column));
    expect(errorsIn({ columns: changed, rows })).toEqual(["5 bad-formula"]);
    const others = rows.map((row, at): RowText => (at === 1 ? [`${row[0]}`, { name: "x" }] : row));
    expect(errorsIn({ columns, rows: others })).toEqual(["10 bad-formula"]);
  });

  test("and what is wrong with other names or with the numbers is reported beside it", () => {
    const changed = columns.map((column) => (column === qty ? { ...qty, name: "Qty" } : column));
    const more: RowText[] = [
      ["d | 1 | 1.00 | 1.00", { name: "Fourth" }],
      ["e | 1 | 1.00 | 7.00", { for: "net", is: "first" }],
      ["f | 1 | 1.00 | 1.00", { for: "item", is: "first" }],
    ];
    expect(errorsIn({ columns: changed, rows: [...rows, ...more] })).toEqual([
      "3 bad-column",
      "11 bad-table",
      "12 wrong-value",
      "13 bad-formula",
    ]);
  });
});

test("the messages say what the cell holds and what the formula gives", () => {
  const messagesFor = (cell: string, is: string): string[] => {
    const columns = [{}, { name: "net", type: "number", decimals: "2", is }];
    return problemsOf(directiveOf({ columns, rows: [`a | ${cell}`] })).map(
      ({ message }) => message,
    );
  };
  expect(messagesFor("1300.00", "1292")).toEqual([
    "Cell 2 holds `1300.00`, and its formula `1292` gives `1292.00`.",
  ]);
  expect(messagesFor("", "-1 / 8")).toEqual([
    "Cell 2 is empty, and its formula `-1 / 8` gives `-0.13`.",
  ]);
  expect(messagesFor("5.00", "1 / 0")).toEqual([
    "Cell 2 holds `5.00`, and its formula `1 / 0` has no value here, so that the cell has to be empty.",
  ]);
  expect(messagesFor("5.00", "qty * 2")).toEqual([
    "The formula names `qty`, and no column has the name `qty`.",
  ]);
});
