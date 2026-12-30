import { describe, expect, test } from "bun:test";
import type { Inline } from "../../src/tree.ts";
import {
  blocksOf,
  bullets,
  codeSpan,
  directive,
  heading,
  image,
  link,
  paragraph,
  problemsOf,
  quote,
  soft,
  titled,
} from "./trees.ts";

// Definitions, by section 3.1, and the links and images that name them, by
// section 3.3.

/** The first inline of a body of these lines, and the errors in it. */
function first(...lines: string[]): Inline | undefined {
  const [block] = blocksOf(...lines);
  return block?.type === "paragraph" ? block.content[0] : undefined;
}

describe("a definition", () => {
  test("gives a target and a title to a link that names it, and is no block", () => {
    const lines = ["[The spec][spec]", "", '[spec]: https://example.org/spec "The specification"'];
    expect(blocksOf(...lines)).toEqual([
      paragraph(1, titled(link("https://example.org/spec", "The spec"), "The specification")),
    ]);
    expect(problemsOf(...lines)).toEqual([]);
  });

  test("may have its target and its title on lines of their own", () => {
    expect(first("[a]", "", "[a]:", "  b", "  'c", "d'")).toEqual(titled(link("b", "a"), "c\nd"));
  });

  test("has a target and a title as a link has them", () => {
    expect(first("[a]", "", "[a]: <b c> (d \\) &amp;)")).toEqual(titled(link("b c", "a"), "d ) &"));
    expect(first("[a]", "", "[a]: <>")).toEqual(link("", "a"));
  });

  test("has no title if nothing is in it", () => {
    for (const title of ['""', "''", "()"]) {
      expect(first("[a]", "", `[a]: b ${title}`), title).toEqual(link("b", "a"));
      expect(first("[a]", "", "[a]: b", title), title).toEqual(link("b", "a"));
    }
  });

  test("has a target, which is empty only between `<` and `>`", () => {
    expect(blocksOf("[a]:", "", "b")).toEqual([paragraph(1, "[a]:"), paragraph(3, "b")]);
  });

  test("needs no space after its colon, but one before its title", () => {
    expect(first("[a]", "", "[a]:b")).toEqual(link("b", "a"));
    expect(first("[a]", "", "[a]: <b>(c)")).toEqual({ type: "text", text: "[a]" });
  });

  test("ends before a title with something after it, if the title has lines of its own", () => {
    expect(blocksOf("[a]: b", '"c" d', "", "[a]")).toEqual([
      paragraph(2, '"c" d'),
      paragraph(4, link("b", "a")),
    ]);
  });

  test("is none with something after its title or its target on their line", () => {
    for (const line of ['[a]: b "c" d', "[a]: b c", "[a] : b", "[a]b"]) {
      expect(blocksOf(line), line).toEqual([paragraph(1, line)]);
    }
  });

  test("stands at the start of a paragraph, after any number of others", () => {
    expect(blocksOf("[a]: b", "[c]: d", "[a] [c]")).toEqual([
      paragraph(3, link("b", "a"), " ", link("d", "c")),
    ]);
  });

  test("ends no paragraph", () => {
    expect(blocksOf("a", "[b]: c")).toEqual([paragraph(1, "a", soft, "[b]: c")]);
  });

  test("may come straight after another block", () => {
    expect(blocksOf("# a", "[b]: c", "[b]")).toEqual([
      heading(1, 1, "a"),
      paragraph(3, link("c", "b")),
    ]);
  });

  test("may be indented by three spaces, and by four it is code", () => {
    expect(first("[a]", "", "   [a]: b")).toEqual(link("b", "a"));
    expect(first("[a]", "", "    [a]: b")).toEqual({ type: "text", text: "[a]" });
  });

  test("may stand in a quote, a list item and a directive, and holds for all of the body", () => {
    const lines = ["[a] [b] [c]", "", "> [a]: 1", "", "- [b]: 2", "", "::: note", "[c]: 3", ":::"];
    expect(blocksOf(...lines)).toEqual([
      paragraph(1, link("1", "a"), " ", link("2", "b"), " ", link("3", "c")),
      quote(3),
      bullets(5, []),
      directive(7, "note"),
    ]);
    expect(problemsOf(...lines)).toEqual([]);
  });

  test("alone over a line of `=` or of one or two hyphens leaves that line as text", () => {
    expect(blocksOf("[a]: b", "===", "[a]")).toEqual([paragraph(2, "===", soft, link("b", "a"))]);
    expect(blocksOf("[a]: b", "-")).toEqual([paragraph(2, "-")]);
    expect(blocksOf("[a]: b", "--")).toEqual([paragraph(2, "--")]);
    expect(blocksOf("[a]: b", "---")).toEqual([{ type: "rule", line: 2 }]);
  });

  test("before the text of a heading over a line is no part of the heading", () => {
    expect(blocksOf("[a]: b", "[a]", "===")).toEqual([heading(2, 1, link("b", "a"))]);
  });
});

describe("the name of a definition", () => {
  test("is the same in another case of its letters and with other spaces between its words", () => {
    expect(first("[the", "SPEC]", "", "[The  Spec]: a")).toEqual(link("a", "the", soft, "SPEC"));
    expect(first("[ΑΓΩ]", "", "[αγω]: a")).toEqual(link("a", "ΑΓΩ"));
    expect(first("[ẞ]", "", "[SS]: a")).toEqual(link("a", "ẞ"));
  });

  test("is another one with any other difference", () => {
    for (const name of ["The-Spec", "TheSpec", "The Spec.", "Thé Spec"]) {
      expect(first(`[${name}]`, "", "[the spec]: a"), name).toEqual({
        type: "text",
        text: `[${name}]`,
      });
    }
  });

  test("has a backslash as a character like any other", () => {
    expect(first("[a\\*]", "", "[a*]: b")).toEqual({ type: "text", text: "[a*]" });
    expect(first("[a\\*]", "", "[a\\*]: b")).toEqual(link("b", "a*"));
    expect(first("[&amp;]", "", "[&]: b")).toEqual({ type: "text", text: "[&]" });
  });

  test("has a backslash before a bracket in it", () => {
    expect(first("[a\\]b]", "", "[a\\]b]: c")).toEqual(link("c", "a]b"));
    expect(blocksOf("[a[b]]: c")).toEqual([paragraph(1, "[a[b]]: c")]);
  });

  test("holds something else than spaces", () => {
    expect(blocksOf("[]: a")).toEqual([paragraph(1, "[]: a")]);
    expect(blocksOf("[ ]: a")).toEqual([paragraph(1, "[ ]: a")]);
  });

  test("has 999 characters at most", () => {
    for (const character of ["é", "\u{1F600}"]) {
      const longest = character.repeat(999);
      expect(first(`[${longest}]`, "", `[${longest}]: a`)).toEqual(link("a", longest));
      expect(first(`[b][${longest}]`, "", `[${longest}]: a`)).toEqual(link("a", "b"));
      const tooLong = `[${longest}b]`;
      expect(blocksOf(`${tooLong}: a`)).toEqual([paragraph(1, `${tooLong}: a`)]);
    }
  });
});

describe("a definition that is an error", () => {
  test("is one that no link and no image names", () => {
    expect(problemsOf("a", "", "[b]: c", "[d]: e")).toEqual([
      "3 unused-definition",
      "4 unused-definition",
    ]);
    expect(problemsOf("`[a]` \\[a] [a](b)", "", "[a]: c")).toEqual(["3 unused-definition"]);
  });

  test("is a second one of a name, and the first one counts", () => {
    const lines = ["[a]", "", "[a]: b", "", "[A]: c"];
    expect(first(...lines)).toEqual(link("b", "a"));
    expect(problemsOf(...lines)).toEqual(["5 duplicate-definition"]);
  });

  test("is on the line where it starts", () => {
    expect(problemsOf("> [a]:", "> b", ">", "> [c]: d").sort()).toEqual([
      "1 unused-definition",
      "4 unused-definition",
    ]);
  });
});

describe("a link by reference", () => {
  test("has text and a name, or a name that is its text", () => {
    const definition = ["", "[a b]: c"];
    expect(first("[*d*][a b]", ...definition)).toEqual(
      link("c", { type: "emph", content: [{ type: "text", text: "d" }] }),
    );
    expect(first("[a b][]", ...definition)).toEqual(link("c", "a b"));
    expect(first("[a b]", ...definition)).toEqual(link("c", "a b"));
  });

  test("is text if the body has no definition of its name", () => {
    expect(blocksOf("[1] a[i][j] [b][] ![c]")).toEqual([paragraph(1, "[1] a[i][j] [b][] ![c]")]);
  });

  test("is not one if a target follows, which comes first", () => {
    expect(first("[a](b)", "", "[a]: c")).toEqual(link("b", "a"));
  });

  test("does not take its text as the name if a name follows that has no definition", () => {
    expect(blocksOf("[a][b]", "", "[a]: c")).toEqual([paragraph(1, "[a][b]")]);
    expect(problemsOf("[a][b]", "", "[a]: c")).toEqual(["3 unused-definition"]);
  });

  test("needs the bracket that closes the name", () => {
    expect(blocksOf("[a][b", "", "[b]: c")).toEqual([paragraph(1, "[a][b")]);
    expect(blocksOf("[a][b", "", "[a]: c")).toEqual([paragraph(1, link("c", "a"), "[b")]);
  });

  test("has no name that holds a bracket with no backslash before it", () => {
    expect(blocksOf("[a [b] c]", "", "[b]: d")).toEqual([
      paragraph(1, "[a ", link("d", "b"), " c]"),
    ]);
    expect(blocksOf("[a [b] c][]", "", "[a \\[b\\] c]: d")).toEqual([paragraph(1, "[a [b] c][]")]);
  });

  test("has nothing between its brackets", () => {
    expect(blocksOf("[a] [b]", "", "[b]: c")).toEqual([paragraph(1, "[a] ", link("c", "b"))]);
    expect(blocksOf("[b]", "[a]", "", "[a]: c")).toEqual([
      paragraph(1, "[b]", soft, link("c", "a")),
    ]);
  });

  test("names nothing with brackets that hold only spaces", () => {
    expect(blocksOf("[] [ ]")).toEqual([paragraph(1, "[] [ ]")]);
  });

  test("may have markup in the name, which is compared as it is written", () => {
    expect(first("[`a` *b*]", "", "[`A` *B*]: c")).toEqual(
      link("c", codeSpan("a"), " ", { type: "emph", content: [{ type: "text", text: "b" }] }),
    );
  });

  test("may be an image", () => {
    const definition = ["", '[a]: asset:b "c"'];
    for (const written of ["![a]", "![a][]"]) {
      expect(first(written, ...definition), written).toEqual(titled(image("asset:b", "a"), "c"));
    }
    expect(first("![d][a]", ...definition)).toEqual(titled(image("asset:b", "d"), "c"));
    expect(problemsOf("![a]", ...definition)).toEqual([]);
  });

  test("names a definition from an image in a link and from a link in an image", () => {
    expect(problemsOf("[![b]](c)", "", "[b]: asset:d")).toEqual([]);
    expect(problemsOf("![[b]](asset:c)", "", "[b]: d")).toEqual([]);
  });
});
