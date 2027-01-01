import { describe, expect, test } from "bun:test";
import { checkLayout } from "../src/layout.ts";
import type { Problem } from "../src/problem.ts";
import type { Asset } from "../src/tree.ts";

const assets: Asset[] = [
  { id: "serif-regular", mediaType: "font/ttf", encoding: "base64", line: 90 },
  { id: "serif-bold", mediaType: "font/otf", encoding: "base64", line: 91 },
  { id: "logo", mediaType: "image/png", encoding: "base64", line: 92 },
  { id: "photo", mediaType: "image/jpeg", encoding: "base64", line: 93 },
  { id: "chart", mediaType: "image/svg+xml", encoding: "utf8", line: 94 },
  { id: "data", mediaType: "text/csv", encoding: "utf8", line: 95 },
];

/**
 * What is wrong with a layout section of these records. The marker of the
 * section is on line 1 of the file, and the first record is on line 2.
 */
function problemsIn(...records: string[]): Problem[] {
  const problems: Problem[] = [];
  const report = (line: number, code: Problem["code"], message: string): void => {
    problems.push({ line, code, message });
  };
  checkLayout(records.join("\n"), 2, assets, report);
  return problems.toSorted((a, b) => a.line - b.line);
}

function errorsIn(...lines: string[]): string[] {
  return problemsIn(...lines).map(({ line, code }) => `${line} ${code}`);
}

/** Which of the records on a page have an error, counted from 1. */
function errorsOnPage(...records: string[]): number[] {
  const before = ["version 1", "face serif-regular", "face serif-bold", "page 595276 841890 1"];
  return problemsIn(...before, ...records).map(({ line, code }) => {
    expect(code).toBe("bad-layout");
    return line - 1 - before.length;
  });
}

/** A font and a word in it, which many a record needs after it. */
const word = ["font 0 11000 000000", "text 100 0 word"];

test("the example of section 10.1 has no error", () => {
  const problems = problemsIn(
    "version 1",
    "face serif-regular",
    "face serif-bold",
    "page 595276 841890 1",
    "anchor 70866 70866 top",
    "font 1 20000 000000",
    "text 90626 70866 Invoice 150846 2026-0412",
    "font 0 11000 000000",
    "text 118834 70866 Due 93611 in 107086 30 124325 days.",
    "rect 70866 120466 66934 550 000000",
  );
  expect(problems).toEqual([]);
});

test("a page with every record has no error", () => {
  const errors = errorsOnPage(
    "rect 0 0 595276 841890 eef5f2",
    "heading 70866 70866 0",
    "anchor 70866 70866 top",
    "comment 70866 70866 100 200 0",
    "block 1",
    "font 1 20000 000000",
    "text 90626 70866 Results",
    "marker 3",
    "font 0 11000 000000 tnum=1 liga=0",
    "text 118834 60000 1.",
    "marker 3",
    "text 118834 65000 1.",
    "block 3",
    "link 70866 110000 5000 12000 https://example.org/a\\sb",
    "lang fr",
    "text 118834 70866 libert\u{E9},",
    "image 80000 100000 6000 6000 logo",
    "lang",
    "text 118834 90000 and",
    "block 5 2",
    "field 70866 130000 90000 15400 full-name",
    "text 140000 71000 Ada 90000 Lovelace",
    "field 70866 150000 9000 9000 size l",
    "block 0",
    "text 800000 297000 1\\s/\\s2",
  );
  expect(errors).toEqual([]);
});

describe("the version", () => {
  test("is the first line", () => {
    expect(errorsIn("page 1 1 1", "version 1")).toEqual(["2 bad-layout"]);
    expect(errorsIn("version 1", "version 1", "page 1 1 1")).toEqual(["3 bad-layout"]);
  });

  test("is missing on the line after the marker if the section is empty", () => {
    expect(errorsIn("")).toEqual(["2 bad-layout"]);
  });

  test("is a number, and is written as one", () => {
    for (const line of [
      "version",
      "version one",
      "version 01",
      "version  1",
      "version 1 ",
      "Version 1",
    ]) {
      expect(errorsIn(line, "page 1 1 1")).toEqual(["2 bad-layout"]);
    }
  });

  test("has to be one that the reader knows, and says how all the rest is to be read", () => {
    expect(errorsIn("version 2", "something new", "")).toEqual(["2 unsupported-layout"]);
    expect(errorsIn("version 0")).toEqual(["2 unsupported-layout"]);
  });
});

describe("a layout with no page", () => {
  test("is an error on the line of the marker", () => {
    expect(errorsIn("version 1")).toEqual(["1 bad-layout"]);
    expect(errorsIn("version 1", "face serif-regular")).toEqual(["1 bad-layout"]);
    expect(errorsIn("version 1", "page 1 1 1")).toEqual([]);
  });

  test("has the errors of its records beside it", () => {
    expect(errorsIn("version 1", "face sans", "circle 1 2 3", "")).toEqual([
      "1 bad-layout",
      "3 bad-layout",
      "4 bad-layout",
      "5 bad-layout",
    ]);
  });

  test("has no error for each record that is on no page", () => {
    expect(errorsIn("version 1", "rect 0 0 1 1 000000", "text 0 0 a", "font 0 1 000000")).toEqual([
      "1 bad-layout",
      // There is no face for the font.
      "5 bad-layout",
    ]);
  });

  test("is not one whose page is written wrongly, which has an error for that", () => {
    expect(errorsIn("version 1", "page 1 1")).toEqual(["3 bad-layout"]);
    expect(errorsIn("version 1", "page 1 1", "rect 0 0 1 1 000000")).toEqual(["3 bad-layout"]);
  });
});

describe("a record", () => {
  test("is a name and its values, with one space between each two", () => {
    expect(errorsOnPage("anchor 1 2 a")).toEqual([]);
    for (const record of ["anchor  1 2 a", "anchor 1 2 a ", " anchor 1 2 a", "anchor\t1 2 a"]) {
      expect(errorsOnPage(record)).toEqual([1]);
    }
  });

  test("is on every line, and no line is empty or a comment", () => {
    expect(errorsOnPage("", "anchor 1 2 a")).toEqual([1]);
    expect(errorsOnPage("# the title", "// the title")).toEqual([1, 2]);
  });

  test("is on the last line of the section too", () => {
    expect(errorsOnPage("anchor 1 2 a", "")).toEqual([2]);
    expect(errorsOnPage("anchor 1 2 a", "", "")).toEqual([2, 3]);
  });

  test("has a name that the section knows", () => {
    expect(errorsOnPage("circle 1 2 3", "constructor", "Rect 1 2 3 4 000000")).toEqual([1, 2, 3]);
  });

  test("has as many values as its form", () => {
    const wrong = [
      "face",
      "face serif-regular serif-bold",
      "page 1 1",
      "page 1 1 1 1",
      "rect 1 2 3 4",
      "rect 1 2 3 4 000000 000000",
      "image 1 2 3 4",
      "anchor 1 2",
      "comment 1 2 3 4",
      "field 1 2 3 4",
      "field 1 2 3 4 size l l",
      "heading 1 2",
      "link 1 2 3 4",
      "marker",
      "marker 1 2",
      "lang en fr",
      "block",
      "block 1 2 3",
      "font 0 1",
      "text 1",
      "text 1 2",
      "text 1 2 a 3",
    ];
    for (const record of wrong) {
      const [name] = record.split(" ");
      const problems = problemsIn("version 1", "face serif-regular", record, "page 1 1 1");
      expect(problems.map(({ line }) => line)).toEqual([4]);
      expect(problems[0]?.message).toContain(`This record is written \`${name}`);
    }
  });

  test("shows its form in the message", () => {
    const messageFor = (record: string): string | undefined =>
      problemsIn("version 1", record, "page 1 1 1")[0]?.message;
    expect(messageFor("text 1")).toBe("This record is written `text <baseline> <x> <word> ...`.");
    expect(messageFor("block")).toBe("This record is written `block <line> [<cell>]`.");
  });
});

describe("a number", () => {
  test("is digits, with a minus sign if it is below zero", () => {
    for (const x of ["0", "7", "10", "-1", "-120"]) {
      expect(errorsOnPage(`anchor ${x} ${x} a`)).toEqual([]);
    }
  });

  test("has at most 15 digits, whatever it counts", () => {
    const records = (number: string): string[] => [
      `anchor ${number} 0 a`,
      `anchor 0 -${number} a`,
      `rect 0 0 ${number} 0 000000`,
      `font 0 ${number} 000000`,
      `block ${number}`,
      `block 1 ${number}`,
      `marker ${number}`,
      `heading 0 0 ${number}`,
      `comment 0 0 0 0 ${number}`,
      `page 1 ${number} 2`,
    ];
    const most = records("9".repeat(15));
    expect(errorsOnPage(...most)).toEqual([]);
    const oneMore = records(`1${"0".repeat(15)}`);
    expect(errorsOnPage(...oneMore)).toEqual(oneMore.map((_, index) => index + 1));
    expect(problemsIn("version 1", `font 1${"0".repeat(15)} 1 000000`, "page 1 1 1")).toEqual([
      {
        line: 3,
        code: "bad-layout",
        message:
          "The face in this `font` record is a whole number, counted from 0, with at most 15 digits, and not `1000000000000000`.",
      },
    ]);
    // The same holds for that of the version, and then nobody can tell which version it is.
    expect(errorsIn(`version ${"9".repeat(15)}`)).toEqual(["2 unsupported-layout"]);
    expect(errorsIn(`version 1${"0".repeat(15)}`)).toEqual(["2 bad-layout"]);
  });

  test("has no plus sign, no zero before a digit, no point and no exponent", () => {
    for (const x of ["+1", "01", "-01", "-0", "00", "1.5", "1e3", "-", "--1", "0x1", "\u{661}"]) {
      expect(errorsOnPage(`anchor ${x} 0 a`)).toEqual([1]);
      expect(errorsOnPage(`anchor 0 ${x} a`)).toEqual([1]);
    }
  });

  test("can be zero and not below it where it is a width, a height or the size of a font", () => {
    expect(errorsOnPage("rect -1 -1 0 0 000000", "image 0 0 0 0 logo")).toEqual([]);
    expect(errorsOnPage("font 0 0 000000", "field 0 0 0 0 a", "link 0 0 0 0 #a")).toEqual([]);
    expect(errorsOnPage("rect 0 0 -1 1 000000", "rect 0 0 1 -1 000000")).toEqual([1, 2]);
    expect(errorsOnPage("font 0 -1 000000", "text 0 0 a")).toEqual([1]);
  });

  test("is above zero where it is the width or the height of a page", () => {
    expect(errorsIn("version 1", "page 1 1 1")).toEqual([]);
    for (const size of ["0 1", "1 0", "0 0", "-1 1", "1 -1"]) {
      expect(errorsIn("version 1", `page ${size} 1`)).toEqual(["3 bad-layout"]);
    }
  });

  test("is not below zero where it counts something", () => {
    expect(errorsOnPage("heading 0 0 0", "comment 0 0 0 0 0")).toEqual([]);
    expect(errorsOnPage("heading 0 0 -1", "comment 0 0 0 0 -1")).toEqual([1, 2]);
  });
});

test("a colour is six hexadecimal digits in lower case", () => {
  expect(errorsOnPage("rect 0 0 1 1 2e6e5a")).toEqual([]);
  for (const colour of ["2E6E5A", "fff", "#2e6e5a", "2e6e5", "2e6e5a0", "2e6e5g", "black"]) {
    expect(errorsOnPage(`rect 0 0 1 1 ${colour}`)).toEqual([1]);
  }
});

test("a word has a space as `\\s` and a backslash as `\\\\`, and no other escape", () => {
  const font = "font 0 11000 000000";
  for (const word of [
    "a",
    "\\s",
    "\\\\",
    "a\\sb",
    "\\\\s",
    "\\\\\\s",
    "\u{65E5}\u{672C}",
    "#",
    "-0",
  ]) {
    expect(errorsOnPage(font, `text 0 0 ${word}`)).toEqual([]);
  }
  for (const word of ["\\", "a\\", "\\n", "\\\\\\", "\\S", "\\s\\"]) {
    expect(errorsOnPage(font, `text 0 0 ${word}`)).toEqual([2]);
  }
});

test("the target of a link holds no control character, and another word may hold a tab", () => {
  const link = (target: string): string => `link 0 0 1 1 ${target}`;
  const allowed = ["#a", "a\\sb", "a\\\\b", "\u{65E5}", "a\u{A0}b", "a\u{AD}b", "a\u{200B}b"];
  expect(errorsOnPage(...allowed.map(link))).toEqual([]);
  for (const code of [0x01, 0x08, 0x09, 0x0b, 0x1b, 0x1f, 0x7f, 0x80, 0x85, 0x9f]) {
    const character = String.fromCharCode(code);
    for (const target of [character, `#a${character}`, `${character}b`]) {
      expect(errorsOnPage(link(target))).toEqual([1]);
    }
  }
  expect(errorsOnPage("font 0 1 000000", "text 0 0 a\tb", "anchor 0 0 \t")).toEqual([]);
  expect(problemsIn("version 1", "page 1 1 1", link("a\u{1B}b"))).toEqual([
    {
      line: 4,
      code: "bad-layout",
      message:
        "The target in this `link` record is text with no control character, in which a space is written `\\s` and a backslash `\\\\`, and not `a\u{FFFD}b`.",
    },
  ]);
});

describe("the faces", () => {
  const page = "page 1 1 1";

  test("follow the version, before any page", () => {
    expect(errorsIn("version 1", "face serif-regular", "face serif-regular", page)).toEqual([]);
    expect(errorsIn("version 1", page, "face serif-regular")).toEqual(["4 bad-layout"]);
    expect(errorsIn("version 1", "rect 0 0 1 1 000000", "face serif-regular", page)).toEqual([
      "3 bad-layout",
    ]);
  });

  test("name font assets of the file", () => {
    expect(errorsIn("version 1", "face serif-regular", "face serif-bold", page)).toEqual([]);
    expect(errorsIn("version 1", "face sans", "face logo", page)).toEqual([
      "3 bad-layout",
      "4 bad-layout",
    ]);
  });

  test("are counted from 0, and a font names one of them", () => {
    expect(errorsOnPage("font 1 11000 000000", "text 0 0 a")).toEqual([]);
    expect(errorsOnPage("font 2 11000 000000", "text 0 0 a")).toEqual([1]);
    expect(errorsOnPage("font -1 11000 000000", "text 0 0 a")).toEqual([1]);
  });

  test("count also where they are in the wrong place, which is one error", () => {
    const font = ["font 2 11000 000000", "text 0 0 a"];
    expect(errorsOnPage("face serif-bold", ...font)).toEqual([1]);
    expect(errorsOnPage(...font, "face serif-bold")).toEqual([3]);
  });
});

test("an image names an image asset of the file", () => {
  expect(errorsOnPage("image 0 0 1 1 logo", "image 0 0 1 1 photo", "image 0 0 1 1 chart")).toEqual(
    [],
  );
  expect(errorsOnPage("image 0 0 1 1 picture", "image 0 0 1 1 data")).toEqual([1, 2]);
});

describe("a face or an asset that is missing", () => {
  test("is one error, on the first record that names it", () => {
    const other = ["font 0 11000 000000", "text 200 0 a"];
    expect(errorsOnPage(...word, "font 7 1 000000", "text 1 0 a", ...other)).toEqual([3]);
    const again = ["font 7 2 000000", "text 2 0 a"];
    expect(errorsOnPage("font 7 1 000000", "text 1 0 a", ...again)).toEqual([1]);
    expect(errorsOnPage("image 0 0 1 1 gone", "page 1 1 2", "image 0 0 1 1 gone")).toEqual([1]);
    expect(errorsIn("version 1", "face gone", "face gone", "page 1 1 1")).toEqual(["3 bad-layout"]);
  });

  test("is an error for each that is", () => {
    expect(errorsOnPage("image 0 0 1 1 gone", "image 0 0 1 1 lost")).toEqual([1, 2]);
  });

  test("is not one whose media type is none, which is an error of the asset", () => {
    const lines: number[] = [];
    const asset: Asset = { id: "sans", mediaType: "ttf", encoding: "base64", line: 9 };
    checkLayout("version 1\nface sans\npage 1 1 1", 2, [asset], (line) => lines.push(line));
    expect(lines).toEqual([]);
  });
});

test("the case of the letters in the media type of an asset does not count", () => {
  const capitals: Asset[] = [
    { id: "sans", mediaType: "font/TTF", encoding: "base64", line: 9 },
    { id: "map", mediaType: "IMAGE/Svg+Xml", encoding: "utf8", line: 10 },
  ];
  const linesOf = (...records: string[]): number[] => {
    const lines: number[] = [];
    checkLayout(["version 1", ...records].join("\n"), 2, capitals, (line) => lines.push(line));
    return lines;
  };
  expect(linesOf("face sans", "page 1 1 1", "image 0 0 1 1 map")).toEqual([]);
  // They still have to be of the right kind.
  expect(linesOf("face map", "page 1 1 1", "image 0 0 1 1 sans")).toEqual([3, 5]);
});

test("of two assets with one id, the first is the one that a record names", () => {
  const twice = [...assets, { ...assets[5], id: "logo" } as Asset];
  const lines: number[] = [];
  const text = "version 1\npage 1 1 1\nimage 0 0 1 1 logo";
  checkLayout(text, 2, twice, (line) => lines.push(line));
  expect(lines).toEqual([]);
});

describe("a page", () => {
  test("holds every record after the faces, and the first that is on none has the error", () => {
    const rect = "rect 0 0 1 1 000000";
    expect(errorsIn("version 1", rect, "text 0 0 a", "page 1 1 1", rect)).toEqual(["3 bad-layout"]);
  });

  test("has any word for its label", () => {
    for (const label of ["1", "iv", "MCMXCIX", "0", "iiii", "A-1", "a\\sb", "\u{4E00}"]) {
      expect(errorsIn("version 1", `page 1 1 ${label}`)).toEqual([]);
    }
    for (const label of ["", "a b", "a\\b"]) {
      expect(errorsIn("version 1", `page 1 1 ${label}`)).toEqual(["3 bad-layout"]);
    }
  });
});

describe("a font", () => {
  test("stands before the first word of a page and before its first field", () => {
    expect(errorsOnPage("text 0 0 a")).toEqual([1]);
    expect(errorsOnPage("field 0 0 1 1 name")).toEqual([1]);
    expect(errorsOnPage(...word, "page 1 1 2", "text 0 0 a")).toEqual([4]);
  });

  test("stands before no other record that has to have one", () => {
    const records = ["rect 0 0 1 1 000000", "image 0 0 1 1 logo", "link 0 0 1 1 #a"];
    expect(errorsOnPage(...records, "anchor 0 0 a", "heading 0 0 0", "block 1", "lang")).toEqual(
      [],
    );
  });

  test("that is missing is one error for a page", () => {
    expect(errorsOnPage("text 0 0 a", "text 1 0 b", "field 0 0 1 1 name")).toEqual([1]);
    expect(errorsOnPage("text 0 0 a", "page 1 1 2", "text 0 0 a")).toEqual([1, 3]);
  });

  test("is not missing where it is written wrongly, which has an error for that", () => {
    expect(errorsOnPage("font 0 11000", "text 0 0 a")).toEqual([1]);
    expect(errorsOnPage("fnt 0 11000 000000", "text 0 0 a", "text 1 0 b")).toEqual([1]);
    expect(errorsOnPage(" font 0 11000 000000", "text 0 0 a")).toEqual([1]);
    // What can be no font keeps nothing from being told, and neither does another page.
    expect(errorsOnPage("", "text 0 0 a")).toEqual([1, 2]);
    expect(errorsOnPage("version 1", "text 0 0 a")).toEqual([1, 2]);
    expect(errorsOnPage("rect 0 0", "text 0 0 a")).toEqual([1, 2]);
    expect(errorsOnPage("fnt 0 11000 000000", "page 1 1 2", "text 0 0 a")).toEqual([1, 3]);
  });

  test("has features of a tag and a whole number", () => {
    const withFeature = (feature: string): number[] =>
      errorsOnPage(`font 0 11000 000000 ${feature}`, "text 0 0 a");
    for (const feature of ["tnum=1", "liga=0", "ss01=2", "liga=0 clig=0 calt=0 tnum=1"]) {
      expect(withFeature(feature)).toEqual([]);
    }
    for (const feature of ["tnum", "tnum=", "tnum=-1", "tnum=on", "num=1", "tnums=1", "=1"]) {
      expect(withFeature(feature)).toEqual([1]);
    }
  });

  test("has features of at most 4294967295, as many as 32 bits can hold", () => {
    const withValue = (value: string): number[] => errorsOnPage(`font 0 1 000000 salt=${value}`);
    for (const value of ["0", "999999999", "4294967295"]) expect(withValue(value)).toEqual([]);
    for (const value of ["4294967296", "9999999999", "9".repeat(15), "9".repeat(400), "01"]) {
      expect(withValue(value)).toEqual([1]);
    }
    expect(problemsIn("version 1", "page 1 1 1", "font 0 1 000000 salt=4294967296")[0]).toEqual({
      line: 4,
      code: "bad-layout",
      message:
        "The feature in this `font` record is a tag of four characters, `=` and a whole number from 0 to 4294967295, such as `tnum=1`, and not `salt=4294967296`.",
    });
  });

  test("has a tag of any four characters of ASCII that can be seen, or a space", () => {
    const withFeature = (feature: string): number[] => errorsOnPage(`font 0 1 000000 ${feature}`);
    for (const feature of ["s\\s01=2", "\\s\\s\\s\\s=1", "a\\\\bc=1", "a=b==1", "!~\"'=0"]) {
      expect(withFeature(feature)).toEqual([]);
    }
    for (const feature of ["s\\01=2", "tn\\um=1", "tn\u{FC}m=1", "tnu\t=1", "a\\\\b=1"]) {
      expect(withFeature(feature)).toEqual([1]);
    }
  });
});

describe("a part of the body", () => {
  test("is a line, or a cell of the row on a line", () => {
    expect(errorsOnPage("block 12", ...word)).toEqual([]);
    expect(errorsOnPage("block 12 0", ...word)).toEqual([]);
    expect(errorsOnPage("block -1", ...word)).toEqual([1]);
    expect(errorsOnPage("block 12 -1", ...word)).toEqual([1]);
  });

  test("is no part with the line 0, which has no cells and no marker", () => {
    expect(errorsOnPage("block 12", ...word, "block 0", "text 0 0 a")).toEqual([]);
    expect(errorsOnPage("block 0 1", ...word)).toEqual([1]);
    expect(errorsOnPage("marker 0", ...word)).toEqual([1]);
  });
});

test("a language is a language tag, or none", () => {
  expect(errorsOnPage("lang pt-BR", ...word, "lang", "text 0 0 a")).toEqual([]);
  expect(errorsOnPage("lang french", ...word)).toEqual([1]);
});

describe("what section 10.2 says of one way to write a layout is no matter of the form", () => {
  const font = "font 0 11000 000000";

  test("a record may say what holds already", () => {
    expect(errorsOnPage(...word, font, "text 200 0 a")).toEqual([]);
    expect(errorsOnPage("block 0", "lang", "block 3", "block 3", "lang fr", "lang fr")).toEqual([]);
  });

  test("a record may be one that nothing needs", () => {
    expect(errorsOnPage(font, "block 3", "marker 3", "lang fr")).toEqual([]);
    expect(errorsOnPage(font, "font 1 9000 000000", "text 0 0 a")).toEqual([]);
  });

  test("the records before a word may stand in any order", () => {
    expect(errorsOnPage("block 3", "lang fr", font, "text 0 0 a")).toEqual([]);
    expect(errorsOnPage(font, "lang fr", "block 3", "text 0 0 a")).toEqual([]);
  });

  test("words on one baseline may be in two records", () => {
    expect(errorsOnPage(...word, "text 100 50 more")).toEqual([]);
  });
});

test("the lines of the errors are those of the file", () => {
  const linesOf = (text: string): number[] => {
    const lines: number[] = [];
    checkLayout(text, 41, assets, (line) => lines.push(line));
    return lines;
  };
  expect(linesOf("version 1\nface sans\npage 1 1 1\ncircle")).toEqual([44, 42]);
  expect(linesOf("version 1")).toEqual([40]);
  expect(linesOf("")).toEqual([41]);
});

test("the time grows with the length of the section and no faster", () => {
  const start = performance.now();
  const words = " 70866 word".repeat(200_000);
  expect(errorsOnPage("font 0 11000 000000", `text 0${words}`)).toEqual([]);
  expect(errorsOnPage("font 0 11000 000000", `text 0 0 ${"\\s".repeat(500_000)}`)).toEqual([]);
  expect(errorsOnPage("\\".repeat(500_001))).toEqual([1]);
  expect(errorsOnPage(...Array<string>(100_000).fill("rect 0 0 1 1 000000"))).toEqual([]);
  expect(performance.now() - start).toBeLessThan(3000);
});

test("whatever the records are, each error is on one of their lines", () => {
  const names = "version face page rect font text image anchor comment field heading link block";
  const parts = [
    ...names.split(" "),
    ..."marker lang 0 0 1 1 1 2 12 -1 -0 01 xii 000000 ABCDEF tnum=1 en top logo".split(" "),
    ...["serif-regular", "a\\sb", "a\\b", "", "é", "\t", "\r"],
  ];
  // Numbers that look like chance and are the same in every run (a generator of Lehmer's kind).
  let state = 1;
  const next = (below: number): number => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
  const some = (most: number, part: () => string): string[] =>
    Array.from({ length: next(most) }, part);
  for (let round = 0; round < 5000; round++) {
    const records = some(12, () => some(8, () => parts[next(parts.length)] ?? "").join(" "));
    const all = ["version 1", "face serif-regular", "page 1 1 1", ...records];
    const places = problemsIn(...all).map(({ line }) => line);
    expect(places.filter((line) => !(line >= 2 && line <= all.length + 1))).toEqual([]);
  }
});
