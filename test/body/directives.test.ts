import { describe, expect, test } from "bun:test";
import {
  blocksOf,
  bullets,
  directive,
  having,
  heading,
  htmlBlock,
  inlinesOf,
  link,
  named,
  paragraph,
  problemsOf,
  quote,
  soft,
} from "./trees.ts";

// Directives of blocks, by section 3.1, and inline directives, by section 3.3.

describe("a directive", () => {
  test("holds the blocks up to a line of three or more colons", () => {
    expect(blocksOf("::: note", "# a", "", "b", ":::", "c")).toEqual([
      directive(1, "note", heading(2, 1, "a"), paragraph(4, "b")),
      paragraph(6, "c"),
    ]);
    expect(blocksOf("::: note", "a", "::::::  ", "b")).toEqual([
      directive(1, "note", paragraph(2, "a")),
      paragraph(4, "b"),
    ]);
  });

  test("has what its attribute block gives", () => {
    expect(blocksOf("::: quote {#a .b lang=fr}", ":::")).toEqual([
      having(directive(1, "quote"), { id: "a", classes: ["b"], attrs: { lang: "fr" } }),
    ]);
  });

  test("may hold directives", () => {
    expect(blocksOf("::: a", "::: b", "c", ":::", "::: d", ":::", "e", ":::")).toEqual([
      directive(1, "a", directive(2, "b", paragraph(3, "c")), directive(5, "d"), paragraph(7, "e")),
    ]);
  });

  test("ends a paragraph, and so does the line that closes it", () => {
    expect(blocksOf("a", "::: b", "c", ":::")).toEqual([
      paragraph(1, "a"),
      directive(2, "b", paragraph(3, "c")),
    ]);
  });

  test("has a name of small letters, digits and hyphens, with a letter first", () => {
    expect(blocksOf("::: page-break-2", ":::")).toEqual([directive(1, "page-break-2")]);
    for (const line of ["::: Note", "::: 2a", "::: -a", "::: a_b", "::: aB", "::: a.b"]) {
      expect(blocksOf(line), line).toEqual([paragraph(1, line)]);
    }
  });

  test("has any letter and digit of other scripts in its name, and as the first of it", () => {
    const words = [
      "größe",
      "École",
      "заметка",
      "注意",
      "ملاحظة",
      "टिप्पणी",
      "e\u{301}",
      "\u{10400}",
    ];
    for (const name of [...words, "é-2", "字2", "٣"]) {
      expect(blocksOf(`::: ${name}`, ":::"), name).toEqual([directive(1, name)]);
      expect(problemsOf(`::: ${name}`, ":::"), name).toEqual([]);
      const leaf = having(directive(1, name), { classes: ["a"] });
      expect(blocksOf(`::${name}{.a}`), name).toEqual([leaf]);
    }
    for (const name of ["Größe", "é_a", "2字", "-字", "«a»", "a€", "😀", "a\u{A0}b", "a\u{200B}"]) {
      expect(blocksOf(`::: ${name}`), name).toEqual([paragraph(1, `::: ${name}`)]);
      expect(problemsOf(`::: ${name}`), name).toEqual(["1 bad-directive"]);
      expect(blocksOf(`:: ${name}`), name).toEqual([paragraph(1, `:: ${name}`)]);
    }
  });

  test("starts with three colons or more, whatever the number that closes it", () => {
    for (const opening of [":::", "::::", "::::::::"]) {
      for (const closing of [":::", "::::", "::::::::"]) {
        const lines = [`${opening} note`, "a", closing];
        expect(blocksOf(...lines), lines[0]).toEqual([directive(1, "note", paragraph(2, "a"))]);
        expect(problemsOf(...lines), lines[0]).toEqual([]);
      }
    }
    expect(blocksOf(": note")).toEqual([paragraph(1, ": note")]);
  });

  test("is closed by the first line of colons, if none in it is open", () => {
    expect(blocksOf(":::: a", "::: b", "::::", "c", ":::")).toEqual([
      directive(1, "a", directive(2, "b"), paragraph(4, "c")),
    ]);
  });

  test("needs no space before its name and before its attribute block", () => {
    const note = having(directive(1, "note"), { classes: ["x"] });
    for (const line of [
      ":::note{.x}",
      "::: note{.x}",
      ":::note {.x}",
      ":::  \tnote \t {.x}",
      ":::note{.x} \t",
    ]) {
      expect(blocksOf(line, ":::"), line).toEqual([note]);
      expect(problemsOf(line, ":::"), line).toEqual([]);
    }
    expect(blocksOf(":::note", ":::")).toEqual([directive(1, "note")]);
  });

  test("is closed by nothing but colons, and at least three of them", () => {
    for (const line of [": : :", ":: :"]) {
      expect(problemsOf("::: note", line), line).toEqual(["1 unclosed-directive"]);
    }
    const lines = ["::: note", "::", ":::"];
    expect(blocksOf(...lines)).toEqual([directive(1, "note", paragraph(2, "::"))]);
    expect(problemsOf(...lines)).toEqual(["2 bad-directive"]);
  });

  test("ends a list, a quote and a table that are in it where it is closed", () => {
    expect(blocksOf("::: note", "- a", ":::", "::: note", "> b", ":::")).toEqual([
      directive(1, "note", bullets(2, [paragraph(2, "a")])),
      directive(4, "note", quote(5, paragraph(5, "b"))),
    ]);
    expect(blocksOf("::: note", "| a |", "|---|", ":::", "b").map((block) => block.type)).toEqual([
      "directive",
      "paragraph",
    ]);
  });

  test("may be in a quote and in a list item, which hold its closing line too", () => {
    expect(blocksOf("> ::: note", "> a", "> :::", "- ::: note", "  b", "  :::")).toEqual([
      quote(1, directive(1, "note", paragraph(2, "a"))),
      bullets(4, [directive(4, "note", paragraph(5, "b"))]),
    ]);
  });
});

describe("a directive with no closing line", () => {
  test("holds all up to the end of what holds it, and is an error", () => {
    expect(blocksOf("> ::: note", "> a", "", "b")).toEqual([
      quote(1, directive(1, "note", paragraph(2, "a"))),
      paragraph(4, "b"),
    ]);
    expect(problemsOf("> ::: note", "> a", "", "b")).toEqual(["1 unclosed-directive"]);
  });

  test("ends with the directive that it is in if one closing line is missing", () => {
    expect(problemsOf("::: a", "::: b", ":::")).toEqual(["1 unclosed-directive"]);
  });
});

describe("a line of three colons or more that opens no directive and closes none", () => {
  test("is an error, and text", () => {
    for (const line of [
      "::: Note",
      ":::Note",
      "::: 2a",
      "::: note {=}",
      "::: note some words",
      "::: note {.x} b",
      "::: note {#a #b}",
      "::: {.x}",
      ":::{.x}",
      "::: note {.x} {.y}",
      "::: ::: note",
      ":::note[b]",
      ":::: .",
    ]) {
      expect(problemsOf(line), line).toEqual(["1 bad-directive"]);
      expect(
        blocksOf(line).map((block) => block.type),
        line,
      ).toEqual(["paragraph"]);
    }
    expect(blocksOf("::: Note *a*")).toEqual([
      paragraph(1, "::: Note ", { type: "emph", content: [{ type: "text", text: "a" }] }),
    ]);
  });

  test("goes on with a paragraph above it, and is an error there too", () => {
    expect(problemsOf("a", "::: Note", "b")).toEqual(["2 bad-directive"]);
    expect(blocksOf("a", "::: Note", "b")).toEqual([
      paragraph(1, "a", soft, "::: Note", soft, "b"),
    ]);
  });

  test("is no line of a paragraph in a quote or in a list item whose marks it lacks", () => {
    expect(problemsOf("> a", "::: Note", "b", ":::")).toEqual(["2 bad-directive"]);
    expect(blocksOf("> a", "::: Note", "b", ":::")).toEqual([
      quote(1, paragraph(1, "a")),
      paragraph(2, "::: Note", soft, "b", soft, ":::"),
    ]);
    expect(blocksOf("- a", ":::")).toEqual([bullets(1, [paragraph(1, "a")]), paragraph(2, ":::")]);
  });

  test("is no error where it is indented by four spaces, and none in code", () => {
    expect(problemsOf("a", "    ::: Note", "", "    ::: Note", "    :::")).toEqual([]);
    expect(problemsOf("```", "::: Note", ":::", "```")).toEqual([]);
    expect(problemsOf("   ::: Note")).toEqual(["1 bad-directive"]);
  });

  test("is no error in the text after a box, nor after a backslash", () => {
    expect(problemsOf("- [ ] ::: Note", "- [x] :::")).toEqual([]);
    expect(problemsOf("\\::: Note")).toEqual([]);
    expect(blocksOf("\\::: Note")).toEqual([paragraph(1, "::: Note")]);
  });

  test("is no error in a block of HTML, which is one error itself", () => {
    expect(problemsOf("<!--", "::: Note", ":::", "-->")).toEqual(["1 raw-html"]);
  });

  test("ends a table and is no row of it, so that it is one error", () => {
    const lines = ["| a |", "|---|", "::: Note", "b", ":::"];
    expect(problemsOf(...lines)).toEqual(["3 bad-directive"]);
    expect(blocksOf(...lines).slice(1)).toEqual([paragraph(3, "::: Note", soft, "b", soft, ":::")]);
    expect(problemsOf("| a |", "|---|", ":::")).toEqual(["3 bad-directive"]);
  });

  test("is no header row of a table", () => {
    expect(problemsOf("::: a | b", "--- | ---")).toEqual(["1 bad-directive"]);
    expect(blocksOf("::: a | b", "--- | ---")).toEqual([
      paragraph(1, "::: a | b", soft, "--- | ---"),
    ]);
  });
});

describe("a line of colons with no directive to close", () => {
  test("is an error, and text", () => {
    expect(problemsOf(":::")).toEqual(["1 bad-directive"]);
    expect(problemsOf("a", ":::::")).toEqual(["2 bad-directive"]);
    expect(blocksOf("a", ":::")).toEqual([paragraph(1, "a", soft, ":::")]);
    expect(problemsOf("::: a", ":::", ":::")).toEqual(["3 bad-directive"]);
    expect(blocksOf("::: a", ":::", ":::")).toEqual([directive(1, "a"), paragraph(3, ":::")]);
  });

  test("is one in a list item or a quote that is in a directive", () => {
    expect(problemsOf("::: a", "- b", "  :::", ":::")).toEqual(["3 bad-directive"]);
    expect(blocksOf("::: a", "- b", "  :::", ":::")).toEqual([
      directive(1, "a", bullets(2, [paragraph(2, "b", soft, ":::")])),
    ]);
    expect(problemsOf("::: a", "> :::", ":::")).toEqual(["2 bad-directive"]);
    expect(problemsOf("::: a", "- :::", ":::")).toEqual(["2 bad-directive"]);
  });

  test("is one outside of the quote or the list item that the directive is in", () => {
    const lines = ["> ::: a", "> b", ":::"];
    expect(problemsOf(...lines).toSorted()).toEqual(["1 unclosed-directive", "3 bad-directive"]);
    expect(blocksOf(...lines)).toEqual([
      quote(1, directive(1, "a", paragraph(2, "b"))),
      paragraph(3, ":::"),
    ]);
  });
});

describe("the line that was to close a badly written directive", () => {
  test("is no second error, and closes no directive around it", () => {
    const lines = ["::: a", "::: Note", "text", ":::", ":::"];
    expect(problemsOf(...lines)).toEqual(["2 bad-directive"]);
    expect(blocksOf(...lines)).toEqual([
      directive(1, "a", paragraph(2, "::: Note", soft, "text", soft, ":::")),
    ]);
  });

  test("is one line for each of them", () => {
    expect(problemsOf("::: a", "::: B", "::: C", ":::", ":::", ":::")).toEqual([
      "2 bad-directive",
      "3 bad-directive",
    ]);
    expect(problemsOf("::: B", ":::", ":::")).toEqual(["1 bad-directive", "3 bad-directive"]);
  });

  test("comes after the lines that close the directives in it", () => {
    expect(problemsOf("::: B", "::: c", ":::", ":::")).toEqual(["1 bad-directive"]);
    expect(blocksOf("::: B", "::: c", ":::", ":::")).toEqual([
      paragraph(1, "::: B"),
      directive(2, "c"),
      paragraph(4, ":::"),
    ]);
  });

  test("is in the same quote or list item", () => {
    expect(problemsOf("- ::: B", "  c", "  :::")).toEqual(["1 bad-directive"]);
    expect(problemsOf("::: B", "- :::", "", ":::")).toEqual(["1 bad-directive", "2 bad-directive"]);
    expect(problemsOf("> ::: B", ":::")).toEqual(["1 bad-directive", "2 bad-directive"]);
  });

  test("need not come", () => {
    expect(problemsOf("::: B", "c")).toEqual(["1 bad-directive"]);
  });

  test("ends a block of HTML, as the line does that closes a directive", () => {
    const lines = ["::: a", "::: B", "<div>", "c", ":::", ":::"];
    expect(problemsOf(...lines)).toEqual(["2 bad-directive", "3 raw-html"]);
    expect(blocksOf(...lines)).toEqual([
      directive(1, "a", paragraph(2, "::: B"), htmlBlock(3, "<div>\nc"), paragraph(5, ":::")),
    ]);
  });
});

describe("a line of two colons and nothing else", () => {
  test("is an error, and text", () => {
    for (const line of ["::", ":: \t", "   ::"]) {
      expect(blocksOf(line), line).toEqual([paragraph(1, "::")]);
      expect(problemsOf(line), line).toEqual(["1 bad-directive"]);
    }
    expect(blocksOf("a", "::", "b")).toEqual([paragraph(1, "a", soft, "::", soft, "b")]);
    expect(problemsOf("a", "::", "b")).toEqual(["2 bad-directive"]);
  });

  test("is one error in a quote, in a list item and under a table", () => {
    expect(problemsOf("> ::")).toEqual(["1 bad-directive"]);
    expect(problemsOf("- ::", "  ::")).toEqual(["1 bad-directive", "2 bad-directive"]);
    const lines = ["| a |", "|---|", "::", "b"];
    expect(problemsOf(...lines)).toEqual(["3 bad-directive"]);
    expect(blocksOf(...lines).slice(1)).toEqual([paragraph(3, "::", soft, "b")]);
  });

  test("is no error where a line of three is none", () => {
    expect(problemsOf("a", "    ::", "", "    ::")).toEqual([]);
    expect(problemsOf("```", "::", "```")).toEqual([]);
    expect(problemsOf("- [ ] ::", "", "\\::")).toEqual([]);
  });

  test("is not the closing line of a badly written directive", () => {
    expect(problemsOf("::: Note", "::", ":::")).toEqual(["1 bad-directive", "2 bad-directive"]);
  });
});

describe("a leaf directive", () => {
  test("is one line with two colons, and holds nothing", () => {
    expect(blocksOf(":: page-break", "a", ":: b {.c}", ":: d")).toEqual([
      directive(1, "page-break"),
      paragraph(2, "a"),
      having(directive(3, "b"), { classes: ["c"] }),
      directive(4, "d"),
    ]);
    expect(problemsOf(":: page-break")).toEqual([]);
  });

  test("needs no space before its name and before its attribute block", () => {
    expect(blocksOf("::note", "a", "::note")).toEqual([
      directive(1, "note"),
      paragraph(2, "a"),
      directive(3, "note"),
    ]);
    for (const line of ["::note{.x}", ":: note{.x}", "::\tnote{.x}", "::  note  {.x} "]) {
      expect(blocksOf(line), line).toEqual([having(directive(1, "note"), { classes: ["x"] })]);
      expect(problemsOf(line), line).toEqual([]);
    }
  });

  test("is text without an error if it is written wrongly", () => {
    for (const line of [
      ":: Note",
      "::Note",
      "::1",
      ":: note words",
      "::note[b]",
      "::note::",
      ":: note {=}",
      ":: {.x}",
      ":: :",
    ]) {
      expect(blocksOf("a", line), line).toEqual([paragraph(1, "a", soft, line)]);
      expect(problemsOf("a", line), line).toEqual([]);
    }
  });
});

describe("a block of HTML in a directive", () => {
  test("ends before the line that closes the directive", () => {
    expect(blocksOf("::: note", "<div>", "a", ":::", "b")).toEqual([
      directive(1, "note", htmlBlock(2, "<div>\na")),
      paragraph(5, "b"),
    ]);
    expect(blocksOf("::: note", "<!-- a", "", ":::", "b -->")).toEqual([
      directive(1, "note", htmlBlock(2, "<!-- a")),
      paragraph(5, "b -->"),
    ]);
  });
});

describe("an inline directive", () => {
  test("has content, an attribute block, or both", () => {
    expect(inlinesOf(":a[b]")).toEqual([named("a", {}, "b")]);
    expect(inlinesOf(":a{#b}")).toEqual([named("a", { id: "b" })]);
    expect(inlinesOf(":span[liberté]{lang=fr}.")).toEqual([
      named("span", { attrs: { lang: "fr" } }, "liberté"),
      { type: "text", text: "." },
    ]);
    expect(inlinesOf(":a[]")).toEqual([named("a", {})]);
  });

  test("is text with neither", () => {
    for (const text of [":a", "a :b c", ":a [b]", ":a {#b}", ":a(b)", ":a(#b}"]) {
      expect(inlinesOf(text), text).toEqual([{ type: "text", text }]);
    }
  });

  test("has a name in ASCII, straight after its colon", () => {
    expect(inlinesOf(":az-09[b]")).toEqual([named("az-09", {}, "b")]);
    for (const text of [": a[b]", ":A[b]", ":1a[b]", ":a_b[c]", ":-a[b]"]) {
      expect(inlinesOf(text), text).toEqual([{ type: "text", text }]);
    }
  });

  test("has no letter of another script in its name, where a sentence may have no spaces", () => {
    for (const text of [":é[b]", ":größe[b]", ":a字[b]", "見て:字[b]{.c}", ":note字{.c}"]) {
      expect(inlinesOf(text), text).toEqual([{ type: "text", text }]);
    }
  });

  test("does not start straight after a letter, a digit or another colon", () => {
    for (const text of [
      "10:30[a]",
      "a::b[c]",
      "a:b[c]",
      "é:b[c]",
      "字:b[c]",
      "कि:b[c]",
      "e\u{301}:b[c]",
      "²:b[c]",
      "Ⅷ:b[c]",
      "::b[c]",
      "a:b{c=d}",
    ]) {
      expect(inlinesOf(text), text).toEqual([{ type: "text", text }]);
    }
  });

  test("starts straight after anything else", () => {
    for (const before of ["(", "_", "€", "Ⓐ", "😀", "\u{a0}", "\u{200b}"]) {
      expect(inlinesOf(`${before}:b[c]`), before).toEqual([
        { type: "text", text: before },
        named("b", {}, "c"),
      ]);
    }
    expect(inlinesOf("(:a[b])_:c[d]")).toEqual([
      { type: "text", text: "(" },
      named("a", {}, "b"),
      { type: "text", text: ")_" },
      named("c", {}, "d"),
    ]);
  });

  test("has its attribute block straight after its content", () => {
    expect(inlinesOf(":a[b] {#c}")).toEqual([named("a", {}, "b"), { type: "text", text: " {#c}" }]);
  });

  test("has text after it if its attribute block is not valid", () => {
    expect(inlinesOf(":a[b]{c}")).toEqual([named("a", {}, "b"), { type: "text", text: "{c}" }]);
    expect(inlinesOf(":a{c}")).toEqual([{ type: "text", text: ":a{c}" }]);
    expect(inlinesOf(":a{b=c", "d=e}")).toHaveLength(3);
  });

  test("holds inlines, a link and another directive too", () => {
    expect(inlinesOf(":a[b [c](d) :e[f]]")).toEqual([
      named("a", {}, "b ", link("d", "c"), " ", named("e", {}, "f")),
    ]);
  });

  test("may be in a link", () => {
    expect(inlinesOf("[a :b[c]](d)")).toEqual([link("d", "a ", named("b", {}, "c"))]);
  });

  test("ends at the bracket that pairs with its own", () => {
    expect(inlinesOf(":a[b [c] d]")).toEqual([named("a", {}, "b [c] d")]);
    expect(inlinesOf(":a[b `]` \\] c]")).toEqual([
      named("a", {}, "b ", { type: "code", text: "]" }, " ] c"),
    ]);
    expect(inlinesOf(":a[b")).toEqual([{ type: "text", text: ":a[b" }]);
  });

  test("is text after a backslash", () => {
    expect(inlinesOf("\\:a{#b}")).toEqual([{ type: "text", text: ":a{#b}" }]);
  });

  test("has no target after it", () => {
    expect(inlinesOf(":a[b](c)")).toEqual([named("a", {}, "b"), { type: "text", text: "(c)" }]);
  });

  test("of several lines may have a line end in its content", () => {
    expect(inlinesOf(":a[b", "c]")).toEqual([named("a", {}, "b", soft, "c")]);
  });
});
