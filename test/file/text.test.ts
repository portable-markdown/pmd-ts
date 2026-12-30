import { describe, expect, test } from "bun:test";
import { read, textOf, type Inline } from "../../src/index.ts";
import { fileWith } from "./files.ts";

const text = (text: string): Inline => ({ type: "text", text });
const code = (text: string): Inline => ({ type: "code", text });
const softbreak: Inline = { type: "softbreak" };
const hardbreak: Inline = { type: "hardbreak" };

/** The text of the first block of a body, which is a paragraph or a heading. */
function textOfFirst(body: string): string | undefined {
  const block = read(fileWith({ body })).document?.body[0];
  return block && "content" in block ? textOf(block.content) : undefined;
}

describe("the text of a paragraph, a heading or a cell (section 2.4)", () => {
  test("it is the characters of its text and of its code spans, without markup", () => {
    const content: Inline[] = [
      text("a"),
      { type: "emph", content: [text("b"), { type: "strong", content: [text("c")] }] },
      { type: "strike", content: [text("d")] },
      code("e*"),
      { type: "link", target: "#x", title: "title", content: [text("f")] },
      { type: "directive", name: "mark", content: [text("g")], attrs: { lang: "en" } },
      { type: "html", text: "<b>" },
    ];
    expect(textOf(content)).toBe("abcde*fg");
  });

  test("a run of spaces, tabs and line ends is one space, also from one inline into the next", () => {
    expect(textOf([text("a \t  b"), softbreak, text("c")])).toBe("a b c");
    expect(textOf([text("a "), code("  b  "), softbreak, text(" c")])).toBe("a b c");
    expect(textOf([text("a "), { type: "emph", content: [text(" b")] }])).toBe("a b");
    expect(textOf([text("a\n\nb")])).toBe("a b");
  });

  test("only spaces, tabs and line ends are taken together", () => {
    expect(textOf([text("a\u{A0}\u{A0} \u{A0}b\u{2003}")])).toBe("a\u{A0}\u{A0} \u{A0}b\u{2003}");
  });

  test("no space is at the start, at the end or beside a hard break, which is a line feed", () => {
    expect(textOf([text(" a "), hardbreak, text(" b ")])).toBe("a\nb");
    expect(textOf([code(" "), hardbreak, hardbreak, softbreak, text("a")])).toBe("\n\na");
    expect(textOf([text(" ")])).toBe("");
    expect(textOf([])).toBe("");
  });

  test("an image, a form field and a page reference are one U+FFFC each", () => {
    const image: Inline = { type: "image", target: "asset:a", alt: "alternative" };
    const objects = ["page", "field", "check", "choice"].map((name): Inline => ({
      type: "directive",
      name,
      content: [text("no")],
      attrs: {},
    }));
    expect(textOf([text("a "), image, text(" b")])).toBe("a \u{FFFC} b");
    expect(textOf(objects)).toBe("\u{FFFC}\u{FFFC}\u{FFFC}\u{FFFC}");
  });

  test("it can be taken from what `read` gives", () => {
    expect(textOfFirst("# The *results*  of `Q3` {#results}\n")).toBe("The results of Q3");
    expect(textOfFirst("One  \n  two\\\n three ![alt](asset:a)\n")).toBe(
      "One\ntwo\nthree \u{FFFC}",
    );
    expect(textOfFirst("a&#10;&#32;b&nbsp;c\n")).toBe("a b\u{A0}c");
  });
});
