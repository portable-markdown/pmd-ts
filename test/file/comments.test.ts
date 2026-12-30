import { describe, expect, test } from "bun:test";
import { read } from "../../src/index.ts";
import { errorsIn, fileWith, messagesIn } from "./files.ts";

const BODY = `# Report

Revenue grew in every region.

## Method {#method}

Returns are counted
in the *quarter* of the sale.

## Results {#results}

Revenue is up 12% over the last quarter.
`;

/** The errors in the comments section of a file. Its first line is line 1. */
function errorsInComments(comments: string, body = BODY): string[] {
  const source = fileWith({ body, after: `%PMD:comments\n${comments}` });
  const linesBefore = source.slice(0, source.indexOf("%PMD:comments")).split("\n").length;
  return read(source).problems.map(({ line, code }) => `${line - linesBefore} ${code}`);
}

/** Whether a comment can quote the passage from the block on a line of the body. */
function canQuote(passage: string, line: number, body: string): boolean {
  const quote = passage.replace(/["\\]/g, "\\$&");
  const errors = errorsInComments(`:: comment {at=${line} quote="${quote}" by=a}\n`, body);
  if (errors.length > 0) expect(errors).toEqual(["1 bad-comment"]);
  return errors.length === 0;
}

describe("the comments section (section 2.4)", () => {
  test("it holds one directive for each comment, whose content is the text of the comment", () => {
    const comments = `::: comment {#c1 at=12 quote="up 12%" by="Sam Lee" date=2026-10-06}
Is this before or after returns?
:::

::: comment {re=c1 by="Jane Doe" date=2026-10-07}
After returns. See [the method](#method).
:::

:: comment {at=3 quote="every region" by="Sam Lee"}
`;
    expect(errorsInComments(comments)).toEqual([]);
    const { document } = read(fileWith({ body: BODY, after: `%PMD:comments\n${comments}` }));
    expect(document?.comments).toHaveLength(3);
    expect(document?.comments?.[2]).toEqual({
      type: "directive",
      line: 25,
      name: "comment",
      attrs: { at: "3", quote: "every region", by: "Sam Lee" },
      children: [],
    });
  });

  test("it holds nothing but comments", () => {
    const comment = ":: comment {by=a}\n";
    expect(errorsInComments("")).toEqual([]);
    expect(errorsInComments("\n\n")).toEqual([]);
    expect(errorsInComments(`Text.\n\n${comment}\n# Heading\n\n:: note {by=a}\n`)).toEqual([
      "1 bad-comment",
      "5 bad-comment",
      "7 bad-comment",
    ]);
    expect(errorsInComments(`> ${comment}`)).toEqual(["1 bad-comment"]);
  });

  test("HTML between two comments is one error, that it is HTML", () => {
    const comment = ":: comment {by=a}\n";
    expect(errorsInComments(`<!-- note -->\n\n${comment}`)).toEqual(["1 raw-html"]);
    expect(errorsInComments("A <b>\n")).toEqual(["1 raw-html", "1 bad-comment"]);
  });

  test("the message says how a comment is written", () => {
    const after = "%PMD:comments\n:: comment {by=Sam Lee}\n";
    expect(messagesIn(fileWith({ after }))).toEqual([
      'The comments section holds `comment` directives and nothing else, each written as in `::: comment {by="Sam Lee"}`.',
    ]);
  });

  test("a badly written comment is one error, with all that it was to hold", () => {
    const comments = `::: comment {by=Sam Lee}
First.

- Second.

# Third
:::

:: comment {by=a}

Text.
`;
    expect(errorsInComments(comments)).toEqual(["1 bad-directive", "11 bad-comment"]);
    expect(errorsInComments(":: comment {by=a}\n:::\n")).toEqual(["2 bad-directive"]);
  });

  test("a comment holds any blocks, other directives among them", () => {
    const comment = "::: comment {by=a}\n# A\n\n- b\n\n::: note\n> c\n:::\n:::\n";
    expect(errorsInComments(comment)).toEqual([]);
  });

  test("a definition in it is for the comments, and one in the body is for the body", () => {
    const definition = "[a]: https://example.org/\n";
    const comment = "::: comment {by=a}\n[a]\n:::\n";
    expect(errorsInComments(`${comment}\n${definition}`)).toEqual([]);
    expect(errorsInComments(comment, definition)).toEqual(["-1 unused-definition"]);
    expect(errorsInComments(definition, "[a]\n")).toEqual(["1 unused-definition"]);
    expect(errorsInComments(`${comment}\n${definition}`, `[a]\n\n${definition}`)).toEqual([]);
  });

  test("a comment holds no form field and no page reference", () => {
    const comment = (text: string) => `::: comment {by=a}\n${text}\n:::\n`;
    expect(errorsInComments(comment(":field{name=a}"))).toEqual(["2 bad-comment"]);
    expect(errorsInComments(comment("*:check{name=a}*"))).toEqual(["2 bad-comment"]);
    expect(errorsInComments(comment("- :choice{name=a value=b}"))).toEqual(["2 bad-comment"]);
    expect(errorsInComments(comment(":page{of=method}"))).toEqual(["2 bad-comment"]);
    const after = `%PMD:comments\n${comment(":field{name=a}")}`;
    const source = fileWith({ body: ":field{name=a}\n", after });
    expect(errorsIn(source)).toEqual(["7 bad-comment"]);
  });
});

describe("the attributes of a comment (section 2.4)", () => {
  test("every comment says who wrote it", () => {
    expect(errorsInComments(":: comment\n")).toEqual(["1 bad-comment"]);
    expect(errorsInComments(":: comment {at=1}\n")).toEqual(["1 bad-comment"]);
    expect(errorsInComments(':: comment {at=1 by=""}\n')).toEqual(["1 bad-comment"]);
  });

  test("its date is written as the date of the document", () => {
    expect(errorsInComments(":: comment {by=a date=2026-10-07}\n")).toEqual([]);
    expect(errorsInComments(":: comment {by=a date=2026-10-07T09:00:00Z}\n")).toEqual([]);
    expect(errorsInComments(":: comment {by=a date=yesterday}\n")).toEqual(["1 bad-comment"]);
    expect(errorsInComments(":: comment {by=a date=2026-02-30}\n")).toEqual(["1 bad-comment"]);
  });

  test("with neither `at` nor `re` it is about the whole document", () => {
    expect(errorsInComments("::: comment {by=a}\nWell done.\n:::\n")).toEqual([]);
  });

  test("other attributes say nothing", () => {
    expect(errorsInComments(":: comment {.urgent by=a state=done lang=fr}\n")).toEqual([]);
  });
});

describe("the block that a comment is about (section 2.4)", () => {
  const at = (line: string) => errorsInComments(`:: comment {at=${line} by=a}\n`);

  test("line 1 is the line after the marker of the body, whatever comes before", () => {
    expect(at("1")).toEqual([]);
    const source = fileWith({
      meta: "title: a\nsubject: b\n",
      body: "One.\n\nTwo.\n",
      after: '%PMD:comments\n:: comment {at=3 quote="Two" by=a}\n',
    });
    expect(errorsIn(source)).toEqual([]);
  });

  test("a block starts on the line", () => {
    for (const line of ["1", "3", "5", "7", "10", "12"]) expect(at(line)).toEqual([]);
    for (const line of ["2", "8", "13", "99", "0"]) expect(at(line)).toEqual(["1 bad-comment"]);
  });

  test.each(["+3", "-3", "3.0", '" 3"', "0x3", "three", '""', "３", "99999999999999999999"])(
    "%s is no line",
    (line) => {
      expect(at(line)).toEqual(["1 bad-comment"]);
    },
  );

  test("of several blocks that start on one line it is the innermost", () => {
    const body = "> - # Title\n>\n>   Text\n\n::: note\n1. One\n:::\n";
    expect(canQuote("Title", 1, body)).toBe(true);
    expect(canQuote("Text", 3, body)).toBe(true);
    expect(canQuote("One", 5, body)).toBe(false);
    expect(canQuote("One", 6, body)).toBe(true);
  });

  test("a row of a table and an empty item are no blocks", () => {
    const body = "| A |\n|--|\n| 1 |\n\n- a\n-\n- b\n";
    const errors = (line: number) => errorsInComments(`:: comment {at=${line} by=a}\n`, body);
    expect(errors(1)).toEqual([]);
    expect(errors(3)).toEqual(["1 bad-comment"]);
    expect(errors(5)).toEqual([]);
    expect(errors(6)).toEqual(["1 bad-comment"]);
  });
});

describe("the passage that a comment quotes (section 2.4)", () => {
  test("the text of the block has exactly its characters", () => {
    expect(canQuote("every region", 3, BODY)).toBe(true);
    expect(canQuote("in each region", 3, BODY)).toBe(false);
    expect(canQuote("Every region", 3, BODY)).toBe(false);
    expect(canQuote("grew  in", 3, BODY)).toBe(false);
    expect(canQuote("Revenue grew in every region.", 3, BODY)).toBe(true);
    expect(canQuote("up 12%", 3, BODY)).toBe(false);
  });

  test("the text has no markup, and a line end in it is a space", () => {
    expect(canQuote("counted in the quarter of", 7, BODY)).toBe(true);
    expect(canQuote("*quarter*", 7, BODY)).toBe(false);
    expect(canQuote("Method", 5, BODY)).toBe(true);
    expect(canQuote("#method", 5, BODY)).toBe(false);
  });

  test("a quote and a backslash in it are written with a backslash", () => {
    expect(canQuote('a "b" \\c', 1, 'It is a "b" \\\\c.\n')).toBe(true);
  });

  test("it never runs across a hard break, an image, a field or a page reference", () => {
    const body = "a\\\nb ![x](asset:x) c :field{name=n} d :page{of=e} e\n";
    const after = (quote: string) =>
      `%PMD:asset x a/b utf8\n%PMD:comments\n:: comment {at=1 quote="${quote}" by=a}\n`;
    const errors = (quote: string) =>
      errorsIn(fileWith({ body: `${body}\n# {#e}\n`, after: after(quote) }));
    for (const quote of ["a", "b", "c", "d", "e"]) expect(errors(quote)).toEqual([]);
    for (const quote of ["a b", "b c", "b x", "c d", "d e", "\u{FFFC}", "b \u{FFFC} c"]) {
      expect(errors(quote)).toEqual(["10 bad-comment"]);
    }
  });

  test("in a table it is in one cell, of the header rows or of the others", () => {
    const body = "| Region | Change |\n|:--|--:|\n| `Asia` | +9% |\n| *Rest* of it | +1% |\n";
    for (const quote of ["Region", "Asia", "+9%", "Rest of"])
      expect(canQuote(quote, 1, body)).toBe(true);
    for (const quote of ["Asia +9%", "+9% Rest", "|", "--"])
      expect(canQuote(quote, 1, body)).toBe(false);
  });

  test("only a paragraph, a heading and a table can be quoted", () => {
    const body = "```\ncode\n```\n\n::: note\ntext\n:::\n\n---\n";
    expect(canQuote("code", 1, body)).toBe(false);
    expect(canQuote("text", 5, body)).toBe(false);
    expect(canQuote("text", 6, body)).toBe(true);
    expect(canQuote("-", 9, body)).toBe(false);
  });

  test("it is not empty, and it is of the block that `at` names", () => {
    expect(canQuote("", 1, BODY)).toBe(false);
    expect(errorsInComments(':: comment {quote="Report" by=a}\n')).toEqual(["1 bad-comment"]);
  });

  test("a line without a block is one error, not one for the quote as well", () => {
    expect(errorsInComments(':: comment {at=2 quote="Report" by=a}\n')).toEqual(["1 bad-comment"]);
  });

  test("the message says what is not there", () => {
    const after = '%PMD:comments\n:: comment {at=1 quote="Reports" by=a}\n';
    expect(messagesIn(fileWith({ body: BODY, after }))).toEqual([
      "The block that `at` names does not have the text `Reports`.",
    ]);
  });
});

describe("replies (section 2.4)", () => {
  const FIRST = "::: comment {#c1 by=a}\n:mark[text]{#inside}\n:::\n";

  test("a reply names another comment, before it or after it", () => {
    expect(
      errorsInComments(`${FIRST}\n:: comment {#c2 re=c1 by=b}\n\n:: comment {re=c2 by=a}\n`),
    ).toEqual([]);
    expect(errorsInComments(`:: comment {re=c1 by=b}\n\n${FIRST}`)).toEqual([]);
  });

  test.each(["c2", "C1", "method", "inside", '""'])("a reply cannot be to %s", (id) => {
    expect(errorsInComments(`${FIRST}\n:: comment {re=${id} by=b}\n`)).toEqual(["5 bad-comment"]);
  });

  test("no comment is a reply to itself", () => {
    expect(errorsInComments(":: comment {#c1 re=c1 by=a}\n")).toEqual(["1 bad-comment"]);
  });

  test("a reply has no `at` and no `quote`", () => {
    const reply = (more: string) => errorsInComments(`${FIRST}\n:: comment {re=c1 by=b ${more}}\n`);
    expect(reply("at=1")).toEqual(["5 bad-comment"]);
    expect(reply('at=1 quote="Report"')).toEqual(["5 bad-comment"]);
    expect(reply('quote="Report"')).toEqual(["5 bad-comment"]);
  });
});
