import { describe, expect, test } from "bun:test";
import { readAttributes } from "../../src/body/attributes.ts";
import type { Attributes } from "../../src/tree.ts";
import { blocksOf, having, heading, paragraph } from "./trees.ts";

// Attribute blocks, by section 3.2.

function attributesOf(text: string): Attributes | undefined {
  return readAttributes(text, 0)?.attributes;
}

describe("an attribute block", () => {
  test("gives an id, classes and values", () => {
    expect(attributesOf('{#id .class key=value other="quoted value"}')).toEqual({
      id: "id",
      classes: ["class"],
      attrs: { key: "value", other: "quoted value" },
    });
  });

  test("has its parts in any order, and any number of classes", () => {
    expect(attributesOf("{a=1 .b #c .d e=2}")).toEqual({
      id: "c",
      classes: ["b", "d"],
      attrs: { a: "1", e: "2" },
    });
  });

  test("leaves out what it has nothing of", () => {
    expect(Object.keys(attributesOf("{#a}") ?? {})).toEqual(["id"]);
    expect(Object.keys(attributesOf("{.a}") ?? {})).toEqual(["classes"]);
    expect(Object.keys(attributesOf("{a=b}") ?? {})).toEqual(["attrs"]);
    expect(attributesOf("{}")).toEqual({});
  });

  test("may have spaces and tabs around its parts", () => {
    expect(attributesOf("{ #a \t .b  }")).toEqual({ id: "a", classes: ["b"] });
  });

  test("has at most one id", () => {
    expect(attributesOf("{#a #b}")).toBeUndefined();
  });

  test("has each key once", () => {
    expect(attributesOf("{a=1 a=1}")).toBeUndefined();
    expect(attributesOf("{a=1 A=1}")).toEqual({ attrs: { a: "1", A: "1" } });
  });

  test("has no spaces, quotes or braces in a value with no quotes around it", () => {
    expect(attributesOf("{a=b c}")).toBeUndefined();
    expect(attributesOf('{a=b"c"}')).toBeUndefined();
    expect(attributesOf("{a={b}")).toBeUndefined();
    expect(attributesOf("{a=x:/?=#.é}")).toEqual({ attrs: { a: "x:/?=#.é" } });
  });

  test("may have a single quote in such a value, but not at its start", () => {
    expect(attributesOf("{by=O'Brien}")).toEqual({ attrs: { by: "O'Brien" } });
    expect(attributesOf("{by=Sam' a='}")).toBeUndefined();
    expect(attributesOf("{by='Sam}")).toBeUndefined();
    expect(attributesOf("{by='}")).toBeUndefined();
  });

  test("may have a value between single quotes too", () => {
    expect(attributesOf("{by='Sam Doe' of='a'}")).toEqual({ attrs: { by: "Sam Doe", of: "a" } });
    expect(attributesOf("{a=''}")).toEqual({ attrs: { a: "" } });
    expect(readAttributes("{a='}'}}", 0)).toEqual({ attributes: { attrs: { a: "}" } }, end: 7 });
    for (const text of ["{a='b'c}", "{a='b\"}", "{a=\"b'}", "{a='b'c'}", "{a='b\nc'}"]) {
      expect(attributesOf(text), text).toBeUndefined();
    }
  });

  test("holds the other kind of quotes between quotes as they are", () => {
    expect(attributesOf('{quote=\'say "no"\' by="Sam\'s"}')).toEqual({
      attrs: { quote: 'say "no"', by: "Sam's" },
    });
  });

  test("has its escapes as text has them, in every value", () => {
    expect(attributesOf('{a="b \\"c\\" \\\\ \\d"}')).toEqual({ attrs: { a: 'b "c" \\ \\d' } });
    expect(attributesOf("{a='b \\'c\\' \\\\ \\d'}")).toEqual({ attrs: { a: "b 'c' \\ \\d" } });
    expect(attributesOf('{a="\\*\\&\\{\\é" b=1\\*2\\\\}')).toEqual({
      attrs: { a: "*&{\\é", b: "1*2\\" },
    });
    expect(attributesOf('{a="b\\\\"}')).toEqual({ attrs: { a: "b\\" } });
    expect(attributesOf('{a="b\\"}')).toBeUndefined();
    expect(attributesOf("{a='b\\'}")).toBeUndefined();
  });

  test("has characters by name and by number in every value", () => {
    expect(attributesOf("{by=\"Smith &amp; Co\" a=&lt;b&#62; c='&quot;&apos;'}")).toEqual({
      attrs: { by: "Smith & Co", a: "<b>", c: "\"'" },
    });
    expect(attributesOf("{a=&#123;&#32;&#125;}")).toEqual({ attrs: { a: "{ }" } });
    expect(attributesOf('{a="\\&amp; &amp;lt; &none; &copy"}')).toEqual({
      attrs: { a: "&amp; &lt; &none; &copy" },
    });
    // They are in values alone.
    for (const text of ["{#&#97;}", "{.&#97;}", "{&#97;=b}", "{a&#61;b}"]) {
      expect(attributesOf(text), text).toBeUndefined();
    }
  });

  test("has a space for a line feed that is written by its name or its number", () => {
    expect(attributesOf('{a="b&#10;c&NewLine;d" e=f&#xA;g h="i&#9;j"}')).toEqual({
      attrs: { a: "b c d", e: "f g", h: "i\tj" },
    });
  });

  test("has no space, quote or brace in a value with no quotes, not after a backslash either", () => {
    for (const text of ["{a=b\\ c}", '{a=b\\"}', "{a=b\\{c}", '{a=\\"b"}']) {
      expect(attributesOf(text), text).toBeUndefined();
    }
    // The block ends at the brace, and the backslash is a character of the value.
    expect(readAttributes("{a=b\\}}", 0)).toEqual({ attributes: { attrs: { a: "b\\" } }, end: 6 });
    expect(attributesOf("{a=\\'b'}")).toEqual({ attrs: { a: "'b'" } });
  });

  test("may have an empty value between quotes, and none without them", () => {
    expect(attributesOf('{a=""}')).toEqual({ attrs: { a: "" } });
    expect(attributesOf("{a=}")).toBeUndefined();
    expect(attributesOf("{a= b=c}")).toBeUndefined();
  });

  test("ends at the first closing brace outside a quoted value", () => {
    expect(readAttributes('{a="}"}}', 0)).toEqual({ attributes: { attrs: { a: "}" } }, end: 7 });
  });

  test("is on one line", () => {
    expect(attributesOf("{a=b\nc=d}")).toBeUndefined();
    expect(attributesOf('{a="b\nc"}')).toBeUndefined();
  });

  test("has its id by the key `id` as well", () => {
    expect(attributesOf("{id=a}")).toEqual({ id: "a" });
    expect(attributesOf("{.b id='größe' c=d}")).toEqual({
      id: "größe",
      classes: ["b"],
      attrs: { c: "d" },
    });
    expect(attributesOf('{id="&#97;"}')).toEqual({ id: "a" });
  });

  test("has classes by the key `class` as well, in the order written", () => {
    expect(attributesOf("{class=a}")).toEqual({ classes: ["a"] });
    expect(attributesOf('{.a class="b c" .d}')).toEqual({ classes: ["a", "b", "c", "d"] });
    expect(attributesOf('{class=" a \t b&#9;c&#10;d "}')).toEqual({
      classes: ["a", "b", "c", "d"],
    });
    for (const none of ["", " ", " \t "]) expect(attributesOf(`{class="${none}"}`)).toEqual({});
  });

  test("keeps the key if its value is no id and no classes", () => {
    for (const value of ["", "a b", "#a", "a.b", " a", "a\u{a0}"]) {
      expect(attributesOf(`{id="${value}"}`), value).toEqual({ attrs: { id: value } });
    }
    for (const value of ["a,b", ".a .b", "a b!", "a\u{a0}b"]) {
      expect(attributesOf(`{.x class="${value}" .y}`), value).toEqual({
        classes: ["x", "y"],
        attrs: { class: value },
      });
    }
  });

  test("keeps the key `id` if it has an id already, whatever comes first", () => {
    expect(attributesOf("{#a id=b}")).toEqual({ id: "a", attrs: { id: "b" } });
    expect(attributesOf("{id=a #a}")).toEqual({ id: "a", attrs: { id: "a" } });
  });

  test("has each of the two keys once, and in small letters", () => {
    for (const text of ["{id=a id=b}", "{class=a class=b}", '{class="" class=""}']) {
      expect(attributesOf(text), text).toBeUndefined();
    }
    expect(attributesOf("{ID=a Class=b}")).toEqual({ attrs: { ID: "a", Class: "b" } });
  });

  test("may have any number of classes in one value", () => {
    const classes = Array.from({ length: 300_000 }, (_, number) => `c${number}`);
    expect(attributesOf(`{class="${classes.join(" ")}"}`)?.classes).toEqual(classes);
  });

  test("has nothing else in it", () => {
    for (const text of ["{a}", "{#}", "{.}", "{=a}", '{"a"}', "{a = b}", "{a,b}", "{# a}"]) {
      expect(attributesOf(text), text).toBeUndefined();
    }
  });

  test("has an id and classes of letters and digits of any script, `_`, `:` and `-`", () => {
    expect(attributesOf("{#Az09_:- .-:_90zA .1}")).toEqual({
      id: "Az09_:-",
      classes: ["-:_90zA", "1"],
    });
    expect(attributesOf("{#überblick .字 .\u{10400} .e\u{301} .कि .٣}")).toEqual({
      id: "überblick",
      classes: ["字", "\u{10400}", "e\u{301}", "कि", "٣"],
    });
    for (const text of [
      "{#a.b}",
      "{.a.b}",
      "{.a#b}",
      "{#a/b}",
      "{.a=b}",
      "{#a'}",
      "{#a€}",
      "{.Ⓐ}",
      "{#a😀}",
      "{.a\u{a0}b}",
      "{#a\u{200b}}",
      "{#\u{200e}a}",
    ]) {
      expect(attributesOf(text), text).toBeUndefined();
    }
  });

  test("has keys of letters and digits of ASCII, `_` and `-`, with a letter first", () => {
    expect(attributesOf("{aZ09_-=1 B=2}")).toEqual({ attrs: { "aZ09_-": "1", B: "2" } });
    for (const text of ["{Ä=1}", "{aé=1}", "{a:b=c}", "{a.b=c}", "{1a=b}", "{_a=b}", "{-a=b}"]) {
      expect(attributesOf(text), text).toBeUndefined();
    }
  });

  test("is text with anything else in it", () => {
    for (const block of ["{#a.b}", "{Ä=1}", "{a:b=c}", "{a=}"]) {
      expect(blocksOf(`# A ${block}`), block).toEqual([heading(1, 1, `A ${block}`)]);
      expect(blocksOf(`:: a ${block}`), block).toEqual([paragraph(1, `:: a ${block}`)]);
    }
    expect(blocksOf("# A {}", "# B {by=O'Brien}")).toEqual([
      heading(1, 1, "A"),
      having(heading(2, 1, "B"), { attrs: { by: "O'Brien" } }),
    ]);
  });

  test("has a space between two parts", () => {
    expect(attributesOf('{a="b"c="d"}')).toBeUndefined();
    expect(attributesOf('{a="b"#c}')).toBeUndefined();
  });

  test("has its closing brace", () => {
    expect(attributesOf("{#a")).toBeUndefined();
    expect(attributesOf('{a="b')).toBeUndefined();
    expect(attributesOf("{")).toBeUndefined();
  });

  test("may have a key that is the name of a part of every object", () => {
    const attributes = attributesOf("{constructor=a toString=b}");
    expect(Object.entries(attributes?.attrs ?? {})).toEqual([
      ["constructor", "a"],
      ["toString", "b"],
    ]);
  });
});
