import { describe, expect, test } from "bun:test";
import {
  characterBefore,
  foldCase,
  isLetterOrDigit,
  isPunctuation,
  isWhitespace,
} from "../../src/body/characters.ts";
import { readEntity } from "../../src/body/escapes.ts";
import { entities } from "../../src/data/entities.ts";

// The tables in `src/data/`, which programs in `tools/` write.

/** How many characters are in a class. */
function count(isIn: (character: number) => boolean): number {
  let found = 0;
  for (let character = 0; character <= 0x10ffff; character++) {
    if (isIn(character)) found++;
  }
  return found;
}

/** Expects which of these characters are in a class and which are not. */
function expectClass(isIn: (character: number) => boolean, inside: string, outside: string): void {
  const characters = Array.from(inside + outside);
  const found = characters.filter((character) => isIn(character.codePointAt(0) ?? 0));
  expect(found.join("")).toBe(inside);
}

describe("the characters of Unicode 16.0.0", () => {
  // The numbers are the totals of the categories in `DerivedGeneralCategory.txt`, and
  // that of the property Alphabetic in `DerivedCoreProperties.txt`.
  test("that are whitespace are the 17 of Zs, a tab, a line end and a form feed", () => {
    expect(count(isWhitespace)).toBe(17 + 3);
    expectClass(
      isWhitespace,
      " \t\n\f\u{a0}\u{1680}\u{2003}\u{202f}\u{3000}",
      "a\v\r\u{85}\u{200b}\u{2028}",
    );
  });

  test("that are punctuation are those of the categories P and S", () => {
    expect(count(isPunctuation)).toBe(855 + 8514);
    expectClass(isPunctuation, "!$+_`~¿«»‿—「±€´©😀", "a1 é字²Ⅷ\u{ad}\u{301}\u{200d}");
  });

  test("that are letters or digits are Alphabetic or of the categories N", () => {
    // The 236 of Nl are Alphabetic as well, but none of the 760 of Nd and the 915 of No.
    expect(count(isLetterOrDigit)).toBe(142_759 + 760 + 915);
    expectClass(
      isLetterOrDigit,
      "aZ09éßǅʰ字ㄱ٣²Ⅷ½Ⓐ\u{903}\u{93f}\u{345}\u{10400}",
      "_-\u{301}\u{94d}\u{200d}😀©\u{a0} ",
    );
  });

  test("that come after the end of a text are in no class", () => {
    for (const isIn of [isWhitespace, isPunctuation, isLetterOrDigit]) {
      expect(isIn("a".charCodeAt(1)), isIn.name).toBe(false);
    }
  });

  test("that are new in version 16.0.0 are among them", () => {
    // The letters and digits of Garay, and the Cyrillic letter tje.
    expect([0x10d40, 0x10d50, 0x1c89].map(isLetterOrDigit)).toEqual([true, true, true]);
    expect(foldCase("\u{1c89}\u{10d50}")).toBe("\u{1c8a}\u{10d70}");
  });
});

describe("the case folding of Unicode", () => {
  test("makes capital and small letters the same", () => {
    expect(foldCase("AÉΣΩЖԱ\u{10400}")).toBe("aéσωжա\u{10428}");
    expect(foldCase("aéσж1-字")).toBe("aéσж1-字");
  });

  test("is the full one, in which a letter can be several", () => {
    expect(foldCase("ß ẞ ﬁ İ")).toBe("ss ss fi i\u{307}");
  });

  test("is not that of Turkish, and joins other forms of one letter", () => {
    expect(foldCase("I")).toBe("i");
    expect(foldCase("ς ſ \u{212a}")).toBe("σ s k");
  });
});

describe("the characters by name", () => {
  test("are the 2,125 names of the HTML Standard that end with a semicolon", () => {
    const names = entities.split(/\s+/).filter((entry) => entry !== "");
    expect(names).toHaveLength(2125);
    for (const entry of names) {
      const name = entry.slice(0, entry.indexOf(":"));
      const read = readEntity(`&${name};`, 0);
      expect(read?.end, name).toBe(name.length + 2);
    }
  });

  test("are one character or two", () => {
    expect(readEntity("&CounterClockwiseContourIntegral;", 0)?.text).toBe("∳");
    expect(readEntity("&NotEqualTilde;", 0)?.text).toBe("≂\u{338}");
    expect(readEntity("&Afr;", 0)?.text).toBe("\u{1d504}");
  });
});

describe("the character before a place", () => {
  test("is a whole one, and half of one where the other half is missing", () => {
    expect(characterBefore("a", 0)).toBeUndefined();
    expect(characterBefore("ab", 1)).toBe(0x61);
    for (const character of [0x10000, 0x103ff, 0x1f600, 0x10ffff]) {
      expect(characterBefore(String.fromCodePoint(character), 2)).toBe(character);
    }
    expect(characterBefore("\u{de00}", 1)).toBe(0xde00);
    expect(characterBefore("a\u{de00}", 2)).toBe(0xde00);
  });
});
