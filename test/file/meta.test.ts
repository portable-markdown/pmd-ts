import { describe, expect, test } from "bun:test";
import { read } from "../../src/index.ts";
import { errorsIn, fileWith, messagesIn } from "./files.ts";

function metaOf(meta: string): [string, string][] | undefined {
  return read(fileWith({ meta })).document?.meta;
}

describe("meta entries (section 2.1)", () => {
  test("the entries are kept in their order, and a key can repeat", () => {
    const meta = "title: Report\nauthor: Jane Doe\nkeyword: b\nauthor: Sam Lee\nkeyword: a\n";
    expect(errorsIn(fileWith({ meta }))).toEqual([]);
    expect(metaOf(meta)).toEqual([
      ["title", "Report"],
      ["author", "Jane Doe"],
      ["keyword", "b"],
      ["author", "Sam Lee"],
      ["keyword", "a"],
    ]);
  });

  test("a value is the rest of the line after the first colon, without spaces and tabs around it", () => {
    expect(metaOf("title:Example\n")).toEqual([["title", "Example"]]);
    expect(metaOf("title: \t a: b  c \t\n")).toEqual([["title", "a: b  c"]]);
    expect(metaOf("title: \u{A0}\n")).toEqual([["title", "\u{A0}"]]);
  });

  test("a key without a fixed meaning is no error, and can repeat", () => {
    expect(errorsIn(fileWith({ meta: "x: 1\nx: 2\nreply-to: a\na1-: b\n" }))).toEqual([]);
  });

  test.each([
    {
      line: "title",
      message: "The line `title` has no colon, and an entry is written `key: value`.",
    },
    {
      line: "",
      message: "The line is empty, and every line of this section is an entry `key: value`.",
    },
    {
      line: " \t",
      message: "The line is empty, and every line of this section is an entry `key: value`.",
    },
    { line: "title:", message: "The entry `title` has no value." },
    { line: "title:  \t", message: "The entry `title` has no value." },
  ])("%j is no entry", ({ line, message }) => {
    const source = fileWith({ meta: `lang: en\n${line}\nauthor: a\n` });
    expect(errorsIn(source)).toEqual(["4 bad-meta"]);
    expect(messagesIn(source)).toEqual([message]);
    expect(read(source).document?.meta).toEqual([
      ["lang", "en"],
      ["author", "a"],
    ]);
  });

  test.each(["Title: a", "1a: a", "-a: a", ": a", " title: a", "title : a", "é: a", "a_b: a"])(
    "%j has no key",
    (line) => {
      expect(errorsIn(fileWith({ meta: `${line}\n` }))).toEqual(["3 bad-meta"]);
    },
  );

  test.each(["title", "date", "lang", "subject"])("there is one entry %s at most", (key) => {
    const value = { date: "2026-10-05", lang: "en" }[key] ?? "a";
    const source = fileWith({ meta: `${key}: ${value}\n${key}: ${value}\n` });
    expect(errorsIn(source)).toEqual(["4 bad-meta"]);
    expect(read(source).document?.meta).toHaveLength(2);
  });

  test("an entry that is one too many has no second error for its value", () => {
    const meta = "date: 2026-10-05\ndate: today\nlang: en\nlang: english\n";
    expect(errorsIn(fileWith({ meta }))).toEqual(["4 bad-meta", "6 bad-meta"]);
  });
});

describe("dates (section 2.1)", () => {
  test.each([
    "2026-10-05",
    "2026-10-05T14:30:00Z",
    "2026-10-05T14:30:00+02:00",
    "2026-10-05T23:59:59-23:59",
    "2024-02-29",
    "2000-02-29",
    "0000-02-29",
    "9999-12-31",
  ])("%s is a date", (date) => {
    expect(errorsIn(fileWith({ meta: `date: ${date}\n` }))).toEqual([]);
  });

  test.each([
    "5 October 2026",
    "2026-10-5",
    "26-10-05",
    "2026-10",
    "20261005",
    "2026/10/05",
    "+2026-10-05",
    "2026-10-05T",
    "2026-10-05T14:30:00",
    "2026-10-05 14:30:00Z",
    "2026-10-05T14:30Z",
    "2026-10-05T14:30:00.5Z",
    "2026-10-05t14:30:00z",
    "2026-10-05T24:00:00Z",
    "2026-10-05T14:60:00Z",
    "2026-10-05T14:30:60Z",
    "2026-10-05T14:30:00+2:00",
    "2026-10-05T14:30:00+0200",
    "2026-10-05T14:30:00+24:00",
    "2026-10-05T14:30:00+02:60",
    "2026-10-05Z",
    "2026-10-05T14:30:00Z and more",
    "٢٠٢٦-١٠-٠٥",
  ])("%s is no date", (date) => {
    const source = fileWith({ meta: `date: ${date}\n` });
    expect(errorsIn(source)).toEqual(["3 bad-meta"]);
    expect(read(source).document?.meta).toEqual([["date", date]]);
  });

  test.each(["2026-02-29", "1900-02-29", "2026-04-31", "2026-13-01", "2026-00-01", "2026-01-00"])(
    "%s is no day of the calendar",
    (date) => {
      expect(messagesIn(fileWith({ meta: `date: ${date}\n` }))).toEqual([
        `The calendar has no day \`${date}\`.`,
      ]);
    },
  );
});

describe("language tags (section 2.1)", () => {
  test.each(["en", "pt-BR", "cmn-Hans-CN", "de-1996", "sl-rozaj-biske-1994", "EN", "en-x-a"])(
    "%s is a language tag",
    (tag) => {
      expect(errorsIn(fileWith({ meta: `lang: ${tag}\n` }))).toEqual([]);
    },
  );

  test.each(["e", "english", "en_GB", "en-", "-en", "en--GB", "en-123456789", "e1", "né", "en-é"])(
    "%s is no language tag",
    (tag) => {
      expect(errorsIn(fileWith({ meta: `lang: ${tag}\n` }))).toEqual(["3 bad-meta"]);
    },
  );
});
