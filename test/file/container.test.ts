import { describe, expect, test } from "bun:test";
import { read } from "../../src/index.ts";
import { errorsIn, fileWith, messagesIn } from "./files.ts";

const ALL = `%PMD-0.1
%PMD:meta
title: Example
%PMD:body
%PMD:style
p { color: #000; }
%PMD:asset one text/plain utf8
1
%PMD:asset two text/plain utf8
2
%PMD:layout
version 1
page 595276 841890 1
%PMD:form
%PMD:comments
%PMD:signature by someone
abc
%PMD:end
`;

/** A file of these markers alone, with a header before them. */
function markers(...names: string[]): string {
  return ["%PMD-0.1", ...names.map((name) => `%PMD:${name}`), ""].join("\n");
}

describe("the first line (section 2)", () => {
  test("it gives the version", () => {
    expect(read(ALL).document?.pmd).toBe("0.1");
  });

  test.each([
    "",
    "PMD-0.1",
    "%PMD",
    "%PMD-",
    "%PMD-0",
    "%PMD-0.",
    "%PMD-.1",
    "%PMD-0.1.0",
    "%PMD-0.1 ",
    " %PMD-0.1",
    "%pmd-0.1",
    "%PMD-a.b",
  ])("%j is no first line", (line) => {
    const source = ALL.replace("%PMD-0.1", line);
    expect(errorsIn(source)).toEqual(["1 bad-header"]);
    expect(read(source).document).toEqual({ ...read(ALL).document, pmd: "" });
  });

  test.each(["9.0", "0.2", "1.0", "0.10", "00.1"])(
    "a reader of 0.1 does not know version %s",
    (version) => {
      const source = ALL.replace("0.1", version);
      expect(errorsIn(source)).toEqual(["1 unsupported-version"]);
      expect(read(source).document).toEqual({ ...read(ALL).document, pmd: version });
    },
  );

  test("a file that starts with a marker has all its sections", () => {
    const source = ALL.slice("%PMD-0.1\n".length);
    expect(errorsIn(source)).toEqual(["1 bad-header"]);
    expect(read(source).document?.meta).toEqual([["title", "Example"]]);
  });

  test("a first line that comes too late is one error, whatever stands before it", () => {
    expect(errorsIn(`\n${ALL}`)).toEqual(["1 bad-header"]);
    expect(errorsIn(`Some text.\n\n${ALL}`)).toEqual(["1 bad-header"]);
    expect(read(`\n${ALL}`).document?.meta).toEqual([["title", "Example"]]);
  });
});

describe("sections (section 2)", () => {
  test("a file can have every section, and only the body and the meta section have to be there", () => {
    expect(errorsIn(ALL)).toEqual([]);
    expect(errorsIn(markers("meta", "body", "end"))).toEqual([]);
  });

  test("a section holds its lines, without the line feed that ends the last one", () => {
    const { style, layout, signature } = read(ALL);
    expect(style).toBe("p { color: #000; }");
    expect(layout).toBe("version 1\npage 595276 841890 1");
    expect(signature).toEqual({ arguments: "by someone", text: "abc" });
  });

  test("with no line it is as empty as with one empty line, and two are one line feed", () => {
    const styleOf = (lines: string) => read(fileWith({ after: `%PMD:style\n${lines}` })).style;
    expect([styleOf(""), styleOf("\n"), styleOf("\n\n")]).toEqual(["", "", "\n"]);
  });

  test("every empty line at the end of the body is one, in a code block that is not closed", () => {
    const codeIn = (body: string) => read(fileWith({ body })).document?.body;
    const code = (text: string) => [{ type: "code", line: 4, info: "", text }];
    expect(codeIn("```\na\n")).toEqual(code("a"));
    expect(codeIn("```\na\n\n")).toEqual(code("a\n"));
    expect(codeIn("```\na\n\n\n")).toEqual(code("a\n\n"));
  });

  test("the document says which of the sections it does not repeat are there", () => {
    const all = read(ALL).document;
    expect([all?.hasStyle, all?.hasLayout, all?.hasSignature]).toEqual([true, true, true]);
    const few = read(markers("meta", "body", "end"));
    expect([few.document?.hasStyle, few.document?.hasLayout]).toEqual([false, false]);
    expect(few.document?.hasSignature).toBe(false);
    expect([few.style, few.layout, few.signature]).toEqual([undefined, undefined, undefined]);
  });

  test("a form and comments are in the document if the file has the section", () => {
    expect(read(ALL).document?.form).toEqual([]);
    expect(read(ALL).document?.comments).toEqual([]);
    const few = read(markers("meta", "body", "end")).document ?? {};
    expect("form" in few || "comments" in few).toBe(false);
  });

  test("a signature marker can stand alone, since its arguments may be left out", () => {
    const source = markers("meta", "body", "signature", "end");
    expect(errorsIn(source)).toEqual([]);
    expect(read(source).signature).toEqual({ arguments: "", text: "" });
  });

  test("it has one space before each argument, and nothing after the last", () => {
    const errorsFor = (marker: string) => errorsIn(markers("meta", "body", marker, "end"));
    for (const given of ["", " a", " a b c"]) {
      expect(errorsFor(`signature${given}`), given).toEqual([]);
    }
    for (const given of [" ", "  ", "  a", " a ", " a  b", "\t", "\ta"]) {
      expect(errorsFor(`signature${given}`), given).toEqual(["4 bad-marker"]);
    }
    expect(read(markers("meta", "body", "signature a b", "end")).signature?.arguments).toBe("a b");
  });

  test("a marker starts a section wherever its line is, and only at the start of a line", () => {
    const inCode = fileWith({ body: "```\n%PMD:style\n```\n" });
    expect(read(inCode).style).toBe("```");
    const inside = fileWith({ meta: "title: %PMD:style\n", after: "%PMD:style\n %PMD:form\n" });
    expect(read(inside).document?.meta).toEqual([["title", "%PMD:style"]]);
    expect(read(inside).style).toBe(" %PMD:form");
  });

  test("a name that is not one of the nine is an unknown section, whose lines say nothing", () => {
    expect(errorsIn(markers("meta", "body", "notes", "end"))).toEqual(["4 unknown-section"]);
    expect(errorsIn(markers("meta", "body", "", "end"))).toEqual(["4 unknown-section"]);
    expect(errorsIn(markers("meta", "body", "Style", "end"))).toEqual(["4 unknown-section"]);
    expect(errorsIn(markers("meta", "body", "styles", "end"))).toEqual(["4 unknown-section"]);
    const source = fileWith({ meta: "title: a\n%PMD:notes\nno entry\n" });
    expect(errorsIn(source)).toEqual(["4 unknown-section"]);
    expect(read(source).document?.meta).toEqual([["title", "a"]]);
  });

  test.each(["meta", "body", "style", "layout", "form", "comments", "end"])(
    "the marker of the section %s takes no arguments",
    (name) => {
      const line = ALL.slice(0, ALL.indexOf(`%PMD:${name}\n`)).split("\n").length;
      for (const more of [" x", " ", "\t"]) {
        const source = ALL.replace(`%PMD:${name}\n`, `%PMD:${name}${more}\n`);
        expect(errorsIn(source)).toEqual([`${line} bad-marker`]);
        expect(read(source).document).toEqual(read(ALL).document);
      }
    },
  );
});

describe("the order of the sections (section 2)", () => {
  test("`meta` and `body` come first, and the first marker that is another one has the error", () => {
    expect(errorsIn(markers("body", "meta", "end"))).toEqual(["2 section-order"]);
    expect(errorsIn(markers("style", "meta", "body", "end"))).toEqual(["2 section-order"]);
    expect(errorsIn(markers("meta", "style", "body", "end"))).toEqual(["3 section-order"]);
    expect(errorsIn(markers("meta", "comments", "body", "style", "end"))).toEqual([
      "3 section-order",
    ]);
  });

  test("so it is if one of the two is missing, or both are", () => {
    expect(errorsIn(markers("body", "style", "end"))).toEqual(["2 section-order"]);
    expect(errorsIn(markers("meta", "style", "end"))).toEqual(["3 section-order"]);
    expect(errorsIn(markers("end"))).toEqual(["2 section-order"]);
  });

  test("a marker with an unknown name has its own error and is passed over", () => {
    expect(errorsIn(markers("notes", "meta", "notes", "body", "end"))).toEqual([
      "2 unknown-section",
      "4 unknown-section",
    ]);
    expect(errorsIn(markers("notes", "body", "meta", "end"))).toEqual([
      "2 unknown-section",
      "3 section-order",
    ]);
    expect(errorsIn(markers("meta", "bodi", "end"))).toEqual([
      "3 unknown-section",
      "4 section-order",
    ]);
  });

  test("after the body, a marker that belongs before the one above it has the error", () => {
    expect(errorsIn(markers("meta", "body", "asset a a/b utf8", "style", "end"))).toEqual([
      "5 section-order",
    ]);
    const assets = ["asset a a/b utf8", "asset b a/b utf8"];
    expect(errorsIn(markers("meta", "body", "form", ...assets, "comments", "end"))).toEqual([
      "5 section-order",
    ]);
  });

  test("a section out of its place is read as if it stood in it", () => {
    const source = "%PMD-0.1\n%PMD:body\n%PMD:meta\ntitle: a\n%PMD:end\n";
    expect(read(source).document?.meta).toEqual([["title", "a"]]);
  });

  test("the message says which section is due, or which one is there twice", () => {
    expect(messagesIn(markers("body", "meta", "end"))).toEqual([
      "The marker `%PMD:meta` does not stand before this one: a file starts with the sections `meta` and `body`.",
    ]);
    expect(messagesIn(markers("meta", "style", "body", "end"))).toEqual([
      "The marker `%PMD:body` does not stand before this one: a file starts with the sections `meta` and `body`.",
    ]);
    expect(messagesIn(markers("meta", "meta", "body", "end"))).toEqual([
      "The file has a second section `meta`, and only assets repeat.",
    ]);
    expect(messagesIn(markers("meta"))).toEqual([
      "The file has no section `body`, which starts with the line `%PMD:body`.",
      "The last line of the file is not `%PMD:end`.",
    ]);
  });

  test("only assets repeat, and of two other sections with one name the first counts", () => {
    const assets = ["asset a a/b utf8", "asset b a/b utf8", "asset c a/b utf8"];
    expect(errorsIn(markers("meta", "body", ...assets, "end"))).toEqual([]);
    expect(errorsIn(markers("meta", "body", "body", "end"))).toEqual(["4 section-order"]);
    expect(errorsIn(markers("meta", "body", "meta", "end"))).toEqual(["4 section-order"]);
    const source = "%PMD-0.1\n%PMD:meta\ntitle: a\n%PMD:meta\ntitle: b\n%PMD:body\n%PMD:end\n";
    expect(errorsIn(source)).toEqual(["4 section-order"]);
    expect(read(source).document?.meta).toEqual([["title", "a"]]);
  });

  test("nothing stands between the first line and the first marker, not even an empty line", () => {
    expect(errorsIn(ALL.replace("%PMD:meta", "\n%PMD:meta"))).toEqual(["2 section-order"]);
    expect(errorsIn(ALL.replace("%PMD:meta", "Hello.\n%PMD:meta"))).toEqual(["2 section-order"]);
    expect(errorsIn(ALL.replace("0.1\n%PMD:meta", "0\n\n%PMD:meta"))).toEqual([
      "1 bad-header",
      "2 section-order",
    ]);
    const unknown = "%PMD-0.1\n\n%PMD:notes\n%PMD:meta\n%PMD:body\n%PMD:end\n";
    expect(errorsIn(unknown)).toEqual(["2 section-order", "3 unknown-section"]);
  });

  test("lines whose marker `%PMD:meta` is missing are no second error", () => {
    const source = "%PMD-0.1\ntitle: a\n%PMD:body\n%PMD:end\n";
    expect(errorsIn(source)).toEqual(["3 section-order"]);
    expect(errorsIn(source.replace("title", "%pmd:meta\ntitle"))).toEqual(["4 section-order"]);
    expect(errorsIn(source.replace("title", "%PMD:meta\ntitle"))).toEqual([]);
  });
});

describe("the end (section 2)", () => {
  test("a file without its last marker is read to where it stops", () => {
    const source = "%PMD-0.1\n%PMD:meta\ntitle: a\n%PMD:body\n%PMD:style\np {}";
    expect(errorsIn(source)).toEqual(["6 missing-end"]);
    expect(errorsIn(`${source}\n`)).toEqual(["6 missing-end"]);
    expect(read(source).style).toBe("p {}");
  });

  test("a marker with an unknown name on the last line is one error", () => {
    expect(errorsIn(markers("meta", "body", "End"))).toEqual(["4 unknown-section"]);
    expect(errorsIn(markers("meta", "body", "End").slice(0, -1))).toEqual(["4 unknown-section"]);
    expect(errorsIn(`${markers("meta", "body", "End")}\n`)).toEqual([
      "4 unknown-section",
      "5 missing-end",
    ]);
  });

  test("a line feed ends the last line, and nothing comes after it", () => {
    const source = markers("meta", "body", "end");
    expect(errorsIn(source.slice(0, -1))).toEqual(["4 bad-end"]);
    expect(errorsIn(`${source}\n`)).toEqual(["5 trailing-data"]);
    expect(errorsIn(`${source}more`)).toEqual(["5 trailing-data"]);
    expect(errorsIn(`${source}%PMD:end\n`)).toEqual(["5 trailing-data"]);
  });

  test("a section after the end is no part of the document", () => {
    const source = `${markers("meta", "body", "end")}%PMD:form\nname: Ada\n`;
    expect(errorsIn(source)).toEqual(["5 trailing-data"]);
    expect("form" in (read(source).document ?? {})).toBe(false);
  });
});

describe("a file with no marker", () => {
  test.each([
    "",
    "\n",
    "# Some Markdown\n\nWith text.\n",
    "# Some Markdown\u{200B}\u{200B}\u{200B}\n\n\u001B[1mWith text.\n",
    // Text in UTF-16, which is UTF-8 as well if all of it is ASCII and no mark is before it.
    "%\0P\0M\0D\0-\0" + "0\0.\0" + "1\0\n\0%\0P\0M\0D\0:\0m\0e\0t\0a\0\n\0",
  ])("%j is no PMD file, which is one error", (source) => {
    expect(errorsIn(source)).toEqual(["1 bad-header"]);
  });

  test.each(["%PMD-0.1", "%PMD-0.1\n"])("%j stops before its sections and its end", (source) => {
    expect(errorsIn(source)).toEqual(["1 section-order", "1 missing-end"]);
  });

  test("the line after a right first line is where the first marker is missing", () => {
    expect(errorsIn("%PMD-0.1\n# Some Markdown\n\nWith text.\n")).toEqual([
      "2 section-order",
      "4 missing-end",
    ]);
  });

  test("there is no document, since its sections cannot be told apart", () => {
    for (const source of ["", "%PMD-0.1\n", "# Some Markdown\n"]) {
      expect("document" in read(source)).toBe(false);
      expect(read(source).bytes("a")).toBeUndefined();
    }
  });
});
