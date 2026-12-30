import { describe, expect, test } from "bun:test";
import { directiveOf, errorsIn, problemsOf } from "./build.ts";

/** Whether a cell of a column with these decimals may hold the text. */
function isNumber(text: string, decimals = 0): boolean {
  const columns = [{ type: "number", decimals: `${decimals}` }];
  const errors = errorsIn({ columns, rows: [text] });
  if (errors.length > 0) expect(errors).toEqual(["5 bad-cell"]);
  return errors.length === 0;
}

function isDate(text: string): boolean {
  return errorsIn({ columns: [{ type: "date" }], rows: [text] }).length === 0;
}

describe("a cell in a column of numbers", () => {
  test("holds a number as section 3.5 writes it", () => {
    for (const text of ["1238.00", "-0.05", "0.00", "10.50", "0.50"]) {
      expect(isNumber(text, 2), text).toBe(true);
    }
    for (const text of ["1238", "1,238.00", ".50", "-0.00"]) {
      expect(isNumber(text, 2), text).toBe(false);
    }
  });

  test("may be empty", () => {
    expect(isNumber("", 2)).toBe(true);
  });

  test("has as many decimals as the column, and no point if there are none", () => {
    expect(isNumber("12")).toBe(true);
    expect(isNumber("12.")).toBe(false);
    expect(isNumber("12.0")).toBe(false);
    expect(isNumber("12.5", 1)).toBe(true);
    expect(isNumber("12.50", 1)).toBe(false);
    expect(isNumber("12.", 1)).toBe(false);
    expect(isNumber("0.123456789", 9)).toBe(true);
    expect(isNumber("0.12345678", 9)).toBe(false);
  });

  test("has a digit before the point, and no zero before another digit there", () => {
    expect(isNumber("0")).toBe(true);
    expect(isNumber("00")).toBe(false);
    expect(isNumber("05")).toBe(false);
    expect(isNumber("00.50", 2)).toBe(false);
    expect(isNumber("01.50", 2)).toBe(false);
    expect(isNumber("-.50", 2)).toBe(false);
    expect(isNumber("-05")).toBe(false);
  });

  test("has a minus sign only if it is below zero, and no other sign", () => {
    expect(isNumber("-5")).toBe(true);
    for (const text of ["-0", "+5", "--5", "-", "- 5", "\u{2212}5", "(5)", "5-"]) {
      expect(isNumber(text), text).toBe(false);
    }
    expect(isNumber("-0.00", 2)).toBe(false);
    expect(isNumber("-0.01", 2)).toBe(true);
  });

  test("has no space, no separator, no exponent and no unit", () => {
    for (const text of ["1 000", "1'000", "1_000", "1.000", "1e3", "5 EUR", "5%", "0x5", "NaN"]) {
      expect(isNumber(text), text).toBe(false);
    }
    expect(isNumber("1 238.00", 2)).toBe(false);
    expect(isNumber("1238,00", 2)).toBe(false);
  });

  test("has at most 18 digits in all", () => {
    const nines = "9".repeat(18);
    expect(isNumber(nines)).toBe(true);
    expect(isNumber(`-${nines}`)).toBe(true);
    expect(isNumber(`1${"0".repeat(18)}`)).toBe(false);
    expect(isNumber("9999999999999999.99", 2)).toBe(true);
    expect(isNumber("-9999999999999999.99", 2)).toBe(true);
    expect(isNumber("10000000000000000.00", 2)).toBe(false);
    expect(isNumber("999999999.999999999", 9)).toBe(true);
    expect(isNumber("1000000000.000000000", 9)).toBe(false);
  });

  test("is plain text, with no emphasis, no escape and no character by its number", () => {
    for (const text of ["*5*", "`5`", "\\5", "\\-5", "&#53;", "[5](#a)", "5 :mark[a]"]) {
      expect(isNumber(text), text).toBe(false);
    }
  });

  test("has the digits 0 to 9 and no others", () => {
    expect(isNumber("\u{665}")).toBe(false);
    expect(isNumber("\u{FF15}")).toBe(false);
  });
});

describe("a cell in a column of dates", () => {
  test("is empty or holds a date as the `date` meta key does", () => {
    const dates = [
      "",
      "2026-10-05",
      "2028-02-29",
      "2026-10-05T14:30:00Z",
      "2026-10-05T14:30:00+02:00",
    ];
    for (const text of dates) expect(isDate(text), text).toBe(true);
    const others = [
      "5 October 2026",
      "2026-2-5",
      "2026-02-29",
      "2026-13-01",
      "2026-10-05T14:30:00",
      "2026-10-05 or later",
      "*2026-10-05*",
      "2026\\-10-05",
    ];
    for (const text of others) expect(isDate(text), text).toBe(false);
  });
});

test("a cell in a column of text holds anything", () => {
  for (const text of ["", "1,238.00", "*5*", "2026"]) {
    expect(errorsIn({ columns: [{ type: "text" }], rows: [text] }), text).toEqual([]);
  }
});

test("a header row is text in every column", () => {
  const columns = [{ type: "number" }, { type: "date" }];
  expect(errorsIn({ columns, head: ["Year | <", "Qty | Day"], rows: ["1 | 2026-10-05"] })).toEqual(
    [],
  );
});

describe("a cell that takes several places", () => {
  test("is held to the type of its first column and not to that of the others", () => {
    const columns = [{ type: "text" }, { type: "number" }, { type: "date" }];
    expect(errorsIn({ columns, rows: ["no figures | < | <"] })).toEqual([]);
    expect(errorsIn({ columns, rows: ["a | 5 | <"] })).toEqual([]);
    expect(errorsIn({ columns, rows: ["a | none | <"] })).toEqual(["7 bad-cell"]);
  });

  test("is held to it once, though it is several rows tall", () => {
    const columns = [{ type: "number" }];
    expect(errorsIn({ columns, rows: ["5", "^", "^"] })).toEqual([]);
    expect(errorsIn({ columns, rows: ["none", "^", "^"] })).toEqual(["5 bad-cell"]);
  });

  test("may not have a mark with an escape in place of a number", () => {
    expect(errorsIn({ columns: [{}, { type: "number" }], rows: ["a | \\<"] })).toEqual([
      "6 bad-cell",
    ]);
  });
});

test("the messages show how a number of the column is written", () => {
  const messageFor = (text: string, decimals: string): string | undefined => {
    const columns = [{}, { type: "number", decimals }];
    return problemsOf(directiveOf({ columns, rows: [`a | ${text}`] }))[0]?.message;
  };
  expect(messageFor("1,238.00", "2")).toBe(
    "Cell 2 holds `1,238.00`, and a number in this column is written like `1238.00`, with 2 decimals, no separators and at most 18 digits.",
  );
  expect(messageFor("12.5", "0")).toBe(
    "Cell 2 holds `12.5`, and a number in this column is written like `1238`, with no decimals, no separators and at most 18 digits.",
  );
  expect(messageFor("-0.00", "2")).toBe("Cell 2 holds `-0.00`, and zero is written without a `-`.");
});
