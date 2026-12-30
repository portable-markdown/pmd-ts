import { describe, expect, test } from "bun:test";
import {
  blocksOf,
  bullets,
  codeBlock,
  directive,
  heading,
  paragraph,
  problemsOf,
  quote,
  soft,
} from "./trees.ts";

// Code blocks, by section 3.1.

describe("a code block between lines of backticks or tildes", () => {
  test("holds its lines as they are written", () => {
    expect(blocksOf("```", "# *a*", "", "  \\b &amp; <c>  ", "```")).toEqual([
      codeBlock(1, "", "# *a*\n\n  \\b &amp; <c>  "),
    ]);
    expect(blocksOf("~~~", "a", "~~~")).toEqual([codeBlock(1, "", "a")]);
  });

  test("needs three marks", () => {
    expect(blocksOf("~~", "a")).toEqual([paragraph(1, "~~", soft, "a")]);
  });

  test("is closed by at least as many of the same mark", () => {
    expect(blocksOf("````", "```", "~~~~", "`````")).toEqual([codeBlock(1, "", "```\n~~~~")]);
    expect(blocksOf("~~~", "```", "~~~~  ", "a")).toEqual([
      codeBlock(1, "", "```"),
      paragraph(4, "a"),
    ]);
  });

  test("is not closed by a line with something after its marks", () => {
    expect(blocksOf("```", "``` a", "```")).toEqual([codeBlock(1, "", "``` a")]);
  });

  test("may be empty", () => {
    expect(blocksOf("```", "```")).toEqual([codeBlock(1, "", "")]);
  });

  test("has an info string after its first marks, without the spaces around it", () => {
    expect(blocksOf("```  rust ignore\t", "a", "```")).toEqual([codeBlock(1, "rust ignore", "a")]);
  });

  test("reads escapes and characters by name and by number in the info string", () => {
    expect(blocksOf("``` a\\*b &copy;&#169;&#xA9; \\c", "```")).toEqual([
      codeBlock(1, "a*b ©©© \\c", ""),
    ]);
  });

  test("has no backtick in the info string after backticks, but may have one after tildes", () => {
    expect(blocksOf("``` a`b", "c")).toEqual([paragraph(1, "``` a`b", soft, "c")]);
    expect(blocksOf("~~~ a`b~", "c", "~~~")).toEqual([codeBlock(1, "a`b~", "c")]);
  });

  test("ends a paragraph", () => {
    expect(blocksOf("a", "```", "b", "```", "c")).toEqual([
      paragraph(1, "a"),
      codeBlock(2, "", "b"),
      paragraph(5, "c"),
    ]);
  });

  test("may be indented by three spaces, which its lines lose as far as they have them", () => {
    expect(blocksOf("   ```", "a", "  b", "   c", "    d", "  ```")).toEqual([
      codeBlock(1, "", "a\nb\nc\n d"),
    ]);
  });

  test("is not closed by a line that is indented by four spaces", () => {
    expect(blocksOf("```", "    ```", "```")).toEqual([codeBlock(1, "", "    ```")]);
  });
});

describe("a code block with no closing line", () => {
  test("goes on to the end of the body, and is an error", () => {
    expect(blocksOf("```", "a", "", "# b")).toEqual([codeBlock(1, "", "a\n\n# b")]);
    expect(problemsOf("a", "", "```", "b")).toEqual(["3 unclosed-fence"]);
  });

  test("ends where the quote or the list item ends that holds it", () => {
    expect(blocksOf("> ```", "> a", "b")).toEqual([
      quote(1, codeBlock(1, "", "a")),
      paragraph(3, "b"),
    ]);
    expect(blocksOf("- ```", "  a", "", "b")).toEqual([
      bullets(1, [codeBlock(1, "", "a\n")]),
      paragraph(4, "b"),
    ]);
    expect(problemsOf("> ```", "> a", "b")).toEqual(["1 unclosed-fence"]);
  });

  test("takes the line that would close the directive that it is in", () => {
    const lines = ["::: note", "```", "a", ":::", "", "b"];
    expect(blocksOf(...lines)).toEqual([directive(1, "note", codeBlock(2, "", "a\n:::\n\nb"))]);
    expect(problemsOf(...lines).sort()).toEqual(["1 unclosed-directive", "2 unclosed-fence"]);
  });

  test("is no error between lines of backticks that has one, or of indented lines", () => {
    expect(problemsOf("```", "a", "```", "", "    b")).toEqual([]);
  });
});

describe("a line of colons in a code block", () => {
  test("is a line of its text", () => {
    expect(blocksOf("::: note", "```", ":::", "```", ":::", "a")).toEqual([
      directive(1, "note", codeBlock(2, "", ":::")),
      paragraph(6, "a"),
    ]);
    expect(blocksOf("::: note", "    :::", ":::")).toEqual([
      directive(1, "note", codeBlock(2, "", ":::")),
    ]);
  });
});

describe("a section marker in a code block", () => {
  test("is written with a backslash, which it loses", () => {
    expect(blocksOf("```", "\\%PMD:end", "\\\\%PMD:end", "\\\\\\%PMD:", "```")).toEqual([
      codeBlock(1, "", "%PMD:end\n\\%PMD:end\n\\\\%PMD:"),
    ]);
    expect(blocksOf("~~~", "\\%PMD:end", "~~~")).toEqual([codeBlock(1, "", "%PMD:end")]);
  });

  test("is only at the start of a line, and in no other case of its letters", () => {
    expect(
      blocksOf("```", " \\%PMD:end", "a\\%PMD:end", "\\%pmd:end", "\\%PMD-0.1", "```"),
    ).toEqual([codeBlock(1, "", " \\%PMD:end\na\\%PMD:end\n\\%pmd:end\n\\%PMD-0.1")]);
  });

  test("is found after what a quote, a list item and the indentation take away", () => {
    expect(blocksOf("> ```", "> \\%PMD:end", "> ```")).toEqual([
      quote(1, codeBlock(1, "", "%PMD:end")),
    ]);
    expect(blocksOf("-  ```", "   \\%PMD:end", "   ```")).toEqual([
      bullets(1, [codeBlock(1, "", "%PMD:end")]),
    ]);
  });

  test("is as it is written in a code block of indented lines", () => {
    expect(blocksOf("    \\%PMD:end")).toEqual([codeBlock(1, "", "\\%PMD:end")]);
  });

  test("is written with a backslash in text too, by the rule for escapes", () => {
    expect(blocksOf("\\%PMD:end")).toEqual([paragraph(1, "%PMD:end")]);
  });
});

describe("a code block of indented lines", () => {
  test("holds its lines without their first four spaces", () => {
    expect(blocksOf("    a", "      *b*", "c")).toEqual([
      codeBlock(1, "", "a\n  *b*"),
      paragraph(3, "c"),
    ]);
  });

  test("holds the blank lines between its lines, and not those after them", () => {
    expect(blocksOf("    a", "", "  ", "      ", "    b", "      ", "", "c")).toEqual([
      codeBlock(1, "", "a\n\n\n  \nb"),
      paragraph(8, "c"),
    ]);
  });

  test("does not end a paragraph", () => {
    expect(blocksOf("a", "    b")).toEqual([paragraph(1, "a", soft, "b")]);
  });

  test("starts where no paragraph is open", () => {
    expect(blocksOf("# a", "    b", "", "c", "", "    d")).toEqual([
      heading(1, 1, "a"),
      codeBlock(2, "", "b"),
      paragraph(4, "c"),
      codeBlock(6, "", "d"),
    ]);
  });

  test("in a list item is indented from where the content of the item starts", () => {
    expect(blocksOf("-     a")).toEqual([bullets(1, [codeBlock(1, "", "a")])]);
    expect(blocksOf("- a", "", "      b", "", "    c")).toEqual([
      bullets(1, [paragraph(1, "a"), codeBlock(3, "", "b"), paragraph(5, "c")]),
    ]);
  });
});
