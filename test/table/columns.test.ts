import { describe, expect, test } from "bun:test";
import type { Directive } from "../../src/tree.ts";
import { columnLine, directiveOf, errorsIn, problemsOf, type RowText } from "./build.ts";

/** The errors in the line of a table's only column, whose cells below the header are empty. */
function errorsWith(attrs: Record<string, string>): string[] {
  return errorsIn({ columns: [attrs], rows: [""] });
}

/** The same for a line with an id or classes. */
function errorsOf(line: Partial<Directive>): string[] {
  const directive = directiveOf({ rows: [""] });
  directive.children.unshift({ ...columnLine({}, 1), ...line });
  return problemsOf(directive).map(({ code }) => code);
}

describe("a `column` line", () => {
  test("needs no attribute", () => {
    expect(errorsWith({})).toEqual([]);
  });

  test("may have classes and no id", () => {
    expect(errorsOf({ classes: ["amount", "sum"] })).toEqual([]);
    expect(errorsOf({ id: "net" })).toEqual(["bad-column"]);
  });

  test("has no attribute but the five of section 3.5", () => {
    expect(
      errorsWith({ name: "net", type: "number", decimals: "2", unit: "EUR", is: "1 / 0" }),
    ).toEqual([]);
    for (const key of ["width", "Name", "align", "constructor", "lang", "for"]) {
      expect(errorsWith({ [key]: "en" }), key).toEqual(["2 bad-column"]);
    }
  });
});

describe("the name of a column", () => {
  test("is a small letter, then small letters, digits and underscores", () => {
    for (const name of ["a", "net", "net_2", "n2", "sum", "above"]) {
      expect(errorsWith({ name }), name).toEqual([]);
    }
    for (const name of ["", "Net", "2net", "_net", "net-2", "net 2", "n\u{E9}t", "net\u{E9}"]) {
      expect(errorsWith({ name }), name).toEqual(["2 bad-column"]);
    }
  });

  test("is that of one column only", () => {
    expect(errorsIn({ columns: [{ name: "a" }, { name: "b" }], rows: ["1 | 2"] })).toEqual([]);
    expect(
      errorsIn({ columns: [{ name: "a" }, { name: "a" }, { name: "a" }], rows: ["1 | 2 | 3"] }),
    ).toEqual(["3 bad-column", "4 bad-column"]);
    expect(errorsIn({ columns: [{}, {}], rows: ["1 | 2"] })).toEqual([]);
  });
});

describe("the type of a column", () => {
  test("is `text`, `number` or `date`", () => {
    for (const type of ["text", "number", "date"]) expect(errorsWith({ type }), type).toEqual([]);
    for (const type of ["", "Number", "integer", "numbers", "constructor"]) {
      expect(errorsWith({ type }), type).toEqual(["2 bad-column"]);
    }
  });

  test("is `text` where the line gives none", () => {
    expect(errorsIn({ columns: [{}], rows: ["1,238.00 EUR"] })).toEqual([]);
  });

  test("that is none leaves the cells and the formulas that read them alone", () => {
    const columns = [
      { name: "a", type: "money", decimals: "2" },
      { name: "b", type: "number", is: "a * 2" },
    ];
    const rows: [string, Record<string, string>] = ["1,00 | 7", { for: "a", is: "sum(above)" }];
    expect(errorsIn({ columns, rows: ["1.00 EUR | 7", rows] })).toEqual(["2 bad-column"]);
  });
});

describe("the decimals of a column", () => {
  test("are a whole number from 0 to 9", () => {
    for (const decimals of ["0", "2", "9"]) {
      expect(errorsWith({ type: "number", decimals }), decimals).toEqual([]);
    }
    for (const decimals of ["", "10", "12", "-1", "+2", "02", "2.0", "two"]) {
      expect(errorsWith({ type: "number", decimals }), decimals).toEqual(["2 bad-column"]);
    }
  });

  test("that are wrong leave the cells of the column alone", () => {
    const columns = [{ name: "qty", type: "number", decimals: "12" }];
    expect(errorsIn({ columns, rows: ["3"] })).toEqual(["2 bad-column"]);
  });
});

describe("what is only for a column of numbers", () => {
  const types: Record<string, string>[] = [{}, { type: "text" }, { type: "date" }];

  test("is its decimals and its unit, which are `bad-column` on another", () => {
    for (const type of types) {
      expect(errorsWith({ ...type, decimals: "2" }), type.type).toEqual(["2 bad-column"]);
      expect(errorsWith({ ...type, unit: "EUR" }), type.type).toEqual(["2 bad-column"]);
    }
  });

  test("is its formula, which is `bad-formula` on another, whether it can be read or not", () => {
    for (const type of types) {
      for (const is of ["1", "1 +", "", "sum(above)", "price * 2"]) {
        expect(errorsWith({ ...type, is }), type.type).toEqual(["2 bad-formula"]);
      }
    }
  });

  test("is one error for a line, since it is the type that is wrong", () => {
    expect(errorsWith({ decimals: "2", unit: "EUR" })).toEqual(["2 bad-column"]);
    expect(errorsWith({ decimals: "12", unit: "EUR", is: "1 +" })).toEqual(["2 bad-formula"]);
  });

  test("is no error of the cells, of their formulas and of a `for` as well", () => {
    const columns = [
      { name: "qty", type: "number" },
      { name: "price", decimals: "2" },
      { name: "net", type: "number", decimals: "2", is: "qty * price" },
    ];
    const rows: RowText[] = [
      "2 | 1.50 | 3.00",
      ["2 | 1.50 | 3.00", { for: "price net", is: "sum(above)" }],
    ];
    expect(errorsIn({ columns, rows })).toEqual(["3 bad-column"]);
    const ofDates = [{ type: "date", unit: "EUR" }];
    expect(errorsIn({ columns: ofDates, rows: ["12"] })).toEqual(["2 bad-column"]);
  });

  test("is an error beside that of a type that is none, if it is wrong itself", () => {
    expect(errorsWith({ type: "money", decimals: "12", is: "1" })).toEqual(["2 bad-column"]);
    expect(errorsWith({ type: "money", is: "1 +" })).toEqual(["2 bad-column", "2 bad-formula"]);
  });
});

test("a unit is any text that is not empty", () => {
  for (const unit of ["EUR", "kg", "%", "m/s2", " "]) {
    expect(errorsWith({ type: "number", unit }), unit).toEqual([]);
  }
  expect(errorsWith({ type: "number", unit: "" })).toEqual(["2 bad-column"]);
  // On a column of another type it is one error, whatever it says.
  expect(errorsWith({ unit: "" })).toEqual(["2 bad-column"]);
  expect(errorsWith({ type: "money", unit: "" })).toEqual(["2 bad-column"]);
});

test("a column without a unit that can be read has its cells checked all the same", () => {
  const columns = [{ name: "net", type: "number", unit: "", is: "2 * 3" }];
  expect(errorsIn({ columns, rows: ["7"] })).toEqual(["2 bad-column", "5 wrong-value"]);
});

test("the messages say how it is written", () => {
  const messageFor = (attrs: Record<string, string>): string | undefined =>
    problemsOf(directiveOf({ columns: [attrs], rows: [""] }))[0]?.message;
  expect(messageFor({ name: "Net" })).toBe(
    "`Net` is no name for a column: it starts with a small letter and goes on with small letters, digits and `_`.",
  );
  expect(messageFor({ type: "money" })).toBe(
    "The `type` of a column is `text`, `number` or `date`, and not `money`.",
  );
  expect(messageFor({ type: "number", decimals: "12" })).toBe(
    "The `decimals` of a column are a whole number from 0 to 9, and not `12`.",
  );
  expect(messageFor({ unit: "EUR" })).toBe(
    "`unit` is for a column of numbers, which has `type=number`.",
  );
  expect(messageFor({ is: "1", unit: "EUR", decimals: "2" })).toBe(
    "`decimals`, `unit` and `is` are for a column of numbers, which has `type=number`.",
  );
});
