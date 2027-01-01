import { describe, expect, test } from "bun:test";
import { read } from "../../src/index.ts";
import { errorsIn, fileWith, messagesIn, utf8 } from "./files.ts";

const FILE = fileWith({ meta: "title: Zoë 😀\n" });

/** The bytes of a text, in which each ÿ is one byte FF, which is not UTF-8. */
function withBrokenBytes(text: string): Uint8Array {
  return new Uint8Array(
    text.split("ÿ").flatMap((part, i) => [...(i ? [0xff] : []), ...utf8(part)]),
  );
}

describe("encoding (section 1)", () => {
  test("a file reads the same from its text and from its bytes", () => {
    expect(errorsIn(FILE)).toEqual([]);
    expect(errorsIn(utf8(FILE))).toEqual([]);
    expect(read(FILE).document?.meta).toEqual([["title", "Zoë 😀"]]);
    expect(read(utf8(FILE)).document).toEqual(read(FILE).document);
  });

  test("a byte order mark is an error, and the rest is read without it", () => {
    for (const source of [`\u{FEFF}${FILE}`, utf8(`\u{FEFF}${FILE}`)]) {
      expect(errorsIn(source)).toEqual(["1 bad-header"]);
      expect(read(source).document).toEqual(read(FILE).document);
    }
  });

  test("bytes that are not UTF-8 are an error on their first line, and are read as U+FFFD", () => {
    const source = withBrokenBytes(fileWith({ meta: "title: Zoë\nsubject: aÿb\nauthor: ÿ\n" }));
    expect(errorsIn(source)).toEqual(["4 bad-header"]);
    expect(read(source).document?.meta).toEqual([
      ["title", "Zoë"],
      ["subject", "a\u{FFFD}b"],
      ["author", "\u{FFFD}"],
    ]);
  });

  test("a character that the end of a line or of the file cuts off is not UTF-8", () => {
    const cut = [...utf8("%PMD-0.1\n%PMD:meta\ntitle: "), 0xe2, 0x82];
    expect(errorsIn(new Uint8Array([...cut, 0x0a, ...utf8("%PMD:body\n%PMD:end\n")]))).toEqual([
      "3 bad-header",
    ]);
    expect(errorsIn(new Uint8Array(cut))).toEqual([
      "3 bad-header",
      "3 section-order",
      "3 missing-end",
    ]);
  });

  test("a file in UTF-16 has one error", () => {
    const text = `\u{FEFF}${FILE}`;
    const units = Array.from({ length: text.length }, (_, at) => text.charCodeAt(at));
    const bytes = new Uint8Array(units.flatMap((unit) => [unit & 0xff, unit >> 8]));
    expect(errorsIn(bytes)).toEqual(["1 bad-header"]);
    expect(messagesIn(bytes)).toEqual([
      "This line holds bytes that are not UTF-8, the encoding of every PMD file.",
    ]);
  });

  test("a first line with bytes that are not UTF-8 or with hidden text has one error", () => {
    expect(errorsIn(withBrokenBytes(FILE.replace("\n", "ÿ\n")))).toEqual(["1 bad-header"]);
    for (const hidden of ["\u{200B}\u{200B}\u{200B}", "\u001B"]) {
      expect(errorsIn(FILE.replace("\n", `${hidden}\n`))).toEqual(["1 hidden-text"]);
      expect(errorsIn(`%PMD-0.1${hidden}\n`)).toEqual(["1 hidden-text"]);
    }
  });

  test("a line that is not meant as the first one is a `bad-header` too", () => {
    const title = "# Title\u{200B}\u{200B}\u{200B}";
    expect(errorsIn(FILE.replace("%PMD-0.1", title))).toEqual(["1 bad-header", "1 hidden-text"]);
    expect(errorsIn("# Title\rText\r")).toEqual(["1 carriage-return", "1 bad-header"]);
    expect(errorsIn(withBrokenBytes("# Titleÿ\n"))).toEqual(["1 bad-header"]);
  });

  test("U+FFFD is a character like any other in a file that is UTF-8", () => {
    expect(errorsIn(utf8(fileWith({ meta: "title: \u{FFFD}\n" })))).toEqual([]);
  });

  test("another control character is hidden text, and is kept in an entry and in an asset", () => {
    const after = "%PMD:asset a text/plain utf8\na\u0000\u001b\n";
    const source = fileWith({ meta: "title: a\u0000\u001bb\n", after });
    expect(errorsIn(source)).toEqual(["3 hidden-text", "6 hidden-text"]);
    expect(read(source).document?.meta).toEqual([["title", "a\u0000\u001bb"]]);
    expect(read(source).bytes("a")).toEqual(utf8("a\u0000\u001b"));
  });

  test("a carriage return is an error wherever it stands", () => {
    expect(errorsIn(fileWith({ meta: "title: a\rb\n" }))).toEqual(["3 carriage-return"]);
    expect(errorsIn(FILE.replace("\n", "\r\n"))).toEqual(["1 carriage-return"]);
  });

  test("the control characters of one line are one error, and a carriage return is another", () => {
    const source = fileWith({ body: "a\b\0\u001Bb\u0085\r\nb\n" });
    expect(errorsIn(source)).toEqual(["4 carriage-return", "4 hidden-text"]);
  });

  test("a file whose lines end with CR LF has one error, and is read as if it had none", () => {
    const source = FILE.replaceAll("\n", "\r\n");
    expect(errorsIn(source)).toEqual(["1 carriage-return"]);
    expect(messagesIn(source)).toEqual([
      "This line and 4 more have a carriage return, and lines end with a line feed alone.",
    ]);
    expect(read(source).document).toEqual(read(FILE).document);
  });

  test("more than one carriage return before a line feed is no more than one", () => {
    const source = FILE.replaceAll("\n", "\r\r\n");
    expect(errorsIn(source)).toEqual(["1 carriage-return"]);
    expect(read(source).document).toEqual(read(FILE).document);
  });

  test("a file whose lines end with CR alone has one error", () => {
    expect(errorsIn(FILE.replaceAll("\n", "\r"))).toEqual(["1 carriage-return"]);
    expect(errorsIn(FILE.replace("0.1", "0\r1"))).toEqual(["1 carriage-return"]);
  });
});
