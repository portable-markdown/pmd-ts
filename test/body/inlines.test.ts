import { describe, expect, test } from "bun:test";
import {
  blocksOf,
  codeSpan,
  emph,
  hard,
  heading,
  html,
  image,
  inlines,
  inlinesOf,
  link,
  named,
  paragraph,
  soft,
  strike,
  strong,
  titled,
} from "./trees.ts";

// Inlines, by section 3.3.

/** Expects each of these texts to be read as nothing but text. */
function expectText(...texts: string[]): void {
  for (const text of texts) expect(inlinesOf(text), text).toEqual(inlines(text));
}

describe("emphasis", () => {
  test("is between asterisks or underscores, and strong between two of them", () => {
    expect(inlinesOf("*a* _b_ **c** __d__")).toEqual(
      inlines(emph("a"), " ", emph("b"), " ", strong("c"), " ", strong("d")),
    );
  });

  test("opens before no whitespace and closes after none", () => {
    expectText("a * b*", "a * b * c", "** a**", "_ a_", "*a\u{a0}*", "*\u{2003}a*");
  });

  test("next to punctuation opens only after whitespace or punctuation", () => {
    expectText('a*"b"*', 'é*"b"*', "a*«b»*", "a*€b*");
    expect(inlinesOf('a *"b"* (*"c"*)')).toEqual(
      inlines("a ", emph('"b"'), " (", emph('"c"'), ")"),
    );
  });

  test("next to punctuation closes only before whitespace or punctuation", () => {
    expectText('*"a"*b');
    expect(inlinesOf('*"a"*.')).toEqual(inlines(emph('"a"'), "."));
  });

  test("may be in a word with asterisks, and not with underscores", () => {
    expect(inlinesOf("a*b*c")).toEqual(inlines("a", emph("b"), "c"));
    expectText("snake_case_name", "a_b_", "_a_b", "字_字_");
  });

  test("with an underscore that could do both opens only after punctuation", () => {
    expect(inlinesOf("a-_(b)_")).toEqual(inlines("a-", emph("(b)")));
    expect(inlinesOf("_(a)_.b")).toEqual(inlines(emph("(a)"), ".b"));
  });

  test("may hold emphasis", () => {
    expect(inlinesOf("*a **b** c*")).toEqual([emph("a ", strong("b"), " c")]);
    expect(inlinesOf("***a***")).toEqual([emph(strong("a"))]);
    expect(inlinesOf("***a** b*")).toEqual([emph(strong("a"), " b")]);
    expect(inlinesOf("**a *b***")).toEqual([strong("a ", emph("b"))]);
  });

  test("pairs a run with a run of its own character", () => {
    expect(inlinesOf("*a _b* c_")).toEqual(inlines(emph("a _b"), " c_"));
    expectText("*a_", "**a__");
  });

  test("follows the rule of three", () => {
    expect(inlinesOf("*a**b*")).toEqual([emph("a**b")]);
    expect(inlinesOf("a***b***c")).toEqual(inlines("a", emph(strong("b")), "c"));
    expect(inlinesOf("**a*b**")).toEqual([strong("a*b")]);
  });

  test("leaves runs and parts of runs that have no partner as text", () => {
    expect(inlinesOf("**a*")).toEqual(inlines("*", emph("a")));
    expect(inlinesOf("*a**")).toEqual(inlines(emph("a"), "*"));
    expectText("*a", "a*", "a ****", "a **");
  });

  test("may go over lines, and not over blocks", () => {
    expect(inlinesOf("*a", "b*")).toEqual([emph("a", soft, "b")]);
    expect(blocksOf("*a", "", "b*")).toEqual([paragraph(1, "*a"), paragraph(3, "b*")]);
  });

  test("takes the start and the end of the text as whitespace", () => {
    expect(inlinesOf("*(a)*")).toEqual([emph("(a)")]);
  });

  test("takes the characters beyond U+FFFF as what they are", () => {
    // U+1F600 is a symbol, and so punctuation here. U+10400 is a letter.
    expectText("a*\u{1F600}*", "_\u{10400}_a", "\u{10400}_a_");
    expect(inlinesOf("*a\u{1F600}*b")).toEqual(inlines("*a\u{1F600}*b"));
    expect(inlinesOf("a\u{1F600}*b*")).toEqual(inlines("a\u{1F600}", emph("b")));
  });
});

describe("struck text", () => {
  test("is between two tildes or one on each side", () => {
    expect(inlinesOf("~~a~~ ~b~")).toEqual(inlines(strike("a"), " ", strike("b")));
  });

  test("pairs a run with the nearest one before it that has as many", () => {
    expect(inlinesOf("~~a ~b~~")).toEqual([strike("a ~b")]);
    expect(inlinesOf("~~a ~b~ c~~")).toEqual([strike("a ", strike("b"), " c")]);
    expect(inlinesOf("~a ~b~")).toEqual(inlines("~a ", strike("b")));
    expectText("~a~~", "~~a~");
  });

  test("is not between three or more", () => {
    expectText("a ~~~b~~~", "a ~~~~b~~~~");
  });

  test("may be in a word", () => {
    expect(inlinesOf("a~b~c")).toEqual(inlines("a", strike("b"), "c"));
  });

  test("opens and closes where asterisks can", () => {
    expectText("~ a~", "~a ~", 'a~"b"~', '~"a"~b');
  });

  test("is text after a backslash", () => {
    expectText("a ~ b");
    expect(inlinesOf("\\~a~")).toEqual(inlines("~a~"));
  });

  test("and emphasis hold each other, and do not cross", () => {
    expect(inlinesOf("*~~a~~*")).toEqual([emph(strike("a"))]);
    expect(inlinesOf("*a ~b* c~")).toEqual(inlines(emph("a ~b"), " c~"));
    expect(inlinesOf("~a *b~ c*")).toEqual(inlines(strike("a *b"), " c*"));
  });
});

describe("code", () => {
  test("is between runs of as many backticks", () => {
    expect(inlinesOf("`a` ``b`c``")).toEqual(inlines(codeSpan("a"), " ", codeSpan("b`c")));
    expectText("`a``", "``a`", "`a");
  });

  test("holds nothing that is read", () => {
    expect(inlinesOf("`*a* \\* &amp; <b> [c](d)`")).toEqual([codeSpan("*a* \\* &amp; <b> [c](d)")]);
    expect(inlinesOf("`a\\`")).toEqual([codeSpan("a\\")]);
  });

  test("loses one space at both ends if it has one at both and more than spaces", () => {
    expect(inlinesOf("`` `a` ``")).toEqual([codeSpan("`a`")]);
    expect(inlinesOf("`  a  `")).toEqual([codeSpan(" a ")]);
    expect(inlinesOf("` a`")).toEqual([codeSpan(" a")]);
    expect(inlinesOf("a `  ` b")).toEqual(inlines("a ", codeSpan("  "), " b"));
  });

  test("has a space for a line end, and keeps the spaces before it", () => {
    expect(inlinesOf("`a  ", "  b`")).toEqual([codeSpan("a   b")]);
  });

  test("starts after no backslash, but a backslash ends nothing in it", () => {
    expect(inlinesOf("\\`a`")).toEqual(inlines("`a`"));
    expect(inlinesOf("\\`a``b``")).toEqual(inlines("`a", codeSpan("b")));
  });
});

describe("a character with a backslash before it", () => {
  test("is text if it is punctuation of ASCII", () => {
    const punctuation = "!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~";
    const written = Array.from(punctuation, (character) => `\\${character}`).join("");
    expect(inlinesOf(`a${written}`)).toEqual(inlines(`a${punctuation}`));
  });

  test("keeps the backslash if it is anything else", () => {
    expectText("\\a \\1 \\é \\« \\\ta \\ b", "a\\");
  });
});

describe("a character by name or by number", () => {
  test("is that character", () => {
    expect(inlinesOf("&copy; &#169; &#xA9; &#XA9;")).toEqual(inlines("© © © ©"));
    expect(inlinesOf("&nbsp;&AMP;&bne;")).toEqual(inlines("\u{a0}&=\u{20e5}"));
    expect(inlinesOf("&#0000065;&#x000041;&#xfF;")).toEqual(inlines("AAÿ"));
  });

  test("is U+FFFD where the number is zero or is no character", () => {
    expect(inlinesOf("&#0;&#xD800;&#xDFFF;&#x110000;&#9999999;")).toEqual(
      inlines("\u{fffd}".repeat(5)),
    );
    expect(inlinesOf("&#x10FFFF;")).toEqual(inlines("\u{10FFFF}"));
  });

  test("needs its semicolon, a name of HTML in its own case, and a number that is short enough", () => {
    expectText(
      ...["&copy", "&Copy;", "&nothing;", "&;", "&#;", "&#x;", "&#a;", "&#xg;"],
      ...["&#00000065;", "&#x0000041;", "& amp;", "a & b", "&#-1;"],
    );
  });

  test("opens and closes nothing", () => {
    expect(inlinesOf("&#42;a&#42; &#91;b](c) &#96;d&#96;")).toEqual(inlines("*a* [b](c) `d`"));
    expect(blocksOf("&#35; a", "&#45;&#45;&#45;")).toEqual([paragraph(1, "# a", soft, "---")]);
  });

  test("is a space that stays at the end of a line", () => {
    expect(inlinesOf("a&#32;", "b&#32;&#32;", "c&#32;")).toEqual(
      inlines("a ", soft, "b  ", soft, "c "),
    );
  });

  test("is read in targets and titles, and not in code", () => {
    expect(inlinesOf('[a](b&amp;c "&quot;") `&amp;`')).toEqual(
      inlines(titled(link("b&c", "a"), '"'), " ", codeSpan("&amp;")),
    );
  });

  test("is read in an address, for its text and its target", () => {
    const address = (text: string) => [link(text, text)];
    expect(inlinesOf("<https://example.org/?a=1&amp;b=2>")).toEqual(
      address("https://example.org/?a=1&b=2"),
    );
    expect(inlinesOf("<ab:&#38;&#x26;&nGt;>")).toEqual(address("ab:&&\u{226b}\u{20d2}"));
    // Once, and a backslash is a character of the address.
    expect(inlinesOf("<ab:&amp;amp;\\&amp;>")).toEqual(address("ab:&amp;\\&"));
    expect(inlinesOf("<ab:&amp&a;&#;&>")).toEqual(address("ab:&amp&a;&#;&"));
  });

  test("is read in an address after the address is found", () => {
    expect(inlinesOf("<ab:c&#32;&gt;&#10;d>")).toEqual([link("ab:c >\nd", "ab:c >\nd")]);
    expect(inlinesOf("<ab&colon;c> &lt;ab:c>")).toEqual(inlines("<ab:c> <ab:c>"));
    expect(inlinesOf("<a&amp;b@c.d>")).toEqual(inlines("<a&b@c.d>"));
  });
});

describe("a link", () => {
  test("has text and a target", () => {
    expect(inlinesOf("[a *b*](c)")).toEqual([link("c", "a ", emph("b"))]);
    expect(inlinesOf("[](a)")).toEqual([link("a")]);
  });

  test("may be an address between `<` and `>`, which is its text and its target", () => {
    expect(inlinesOf("<https://example.org/>")).toEqual([
      link("https://example.org/", "https://example.org/"),
    ]);
    expect(inlinesOf("<name@example.org>")).toEqual([
      link("mailto:name@example.org", "name@example.org"),
    ]);
    expect(inlinesOf("<a+b.c-d:*&*\\*>")).toEqual([link("a+b.c-d:*&*\\*", "a+b.c-d:*&*\\*")]);
  });

  test("is no address by anything else", () => {
    expectText("https://example.org/", "name@example.org", "<a:b", "<ab:c d>", "<a b@c.d>");
    expect(inlinesOf("<ab:>")).toEqual([link("ab:", "ab:")]);
    expectText("<a@-b.c>", "<@b.c>", "<a@b_c>", "<a@.b>", "<a@b-.c>", "<a::b>", "<1a:b>");
  });

  test("may be an address with a scheme of 2 to 32 characters, or with parts of up to 63", () => {
    const scheme = "a".repeat(32);
    expect(inlinesOf(`<${scheme}:b>`)).toEqual([link(`${scheme}:b`, `${scheme}:b`)]);
    const part = "b".repeat(63);
    expect(inlinesOf(`<a@${part}.c>`)).toEqual([link(`mailto:a@${part}.c`, `a@${part}.c`)]);
    expectText(`<a${scheme}:b>`, `<a@b${part}.c>`);
  });

  test("holds no link: of two, the inner one is the link", () => {
    expect(inlinesOf("[a [b](c) d](e)")).toEqual(inlines("[a ", link("c", "b"), " d](e)"));
    expect(inlinesOf("[a *[b](c)* d](e)")).toEqual(inlines("[a ", emph(link("c", "b")), " d](e)"));
    expect(inlinesOf("[a <bc:d> e](f)")).toEqual(inlines("[a ", link("bc:d", "bc:d"), " e](f)"));
  });

  test("holds an image, and an image holds a link", () => {
    expect(inlinesOf("[a ![b](asset:c)](d)")).toEqual([link("d", "a ", image("asset:c", "b"))]);
    expect(inlinesOf("![a [b](c)](asset:d)")).toEqual([image("asset:d", "a b")]);
  });

  test("pairs its brackets, but for those in code and after a backslash", () => {
    expect(inlinesOf("[a [b] c](d)")).toEqual([link("d", "a [b] c")]);
    expect(inlinesOf("[a `]` \\] b](c)")).toEqual([link("c", "a ", codeSpan("]"), " ] b")]);
    expect(inlinesOf("[a] b](c)")).toEqual(inlines("[a] b](c)"));
    expect(inlinesOf("[a [b](c)")).toEqual(inlines("[a ", link("c", "b")));
  });

  test("has its target straight after its text", () => {
    expectText("[a] (b)", "[a", "[a]b)", "[a]bc)");
    expect(inlinesOf("[a]", "(b)")).toEqual(inlines("[a]", soft, "(b)"));
  });
});

describe("a target", () => {
  test("may be empty", () => {
    expect(inlinesOf("[a]() [b](<>)")).toEqual(inlines(link("", "a"), " ", link("", "b")));
  });

  test("holds no space and no control character where it is written as it is", () => {
    expectText("[a](b c)", "[a](b\u{1}c)", "[a](b\u{7f})");
    expect(inlinesOf("[a](b\u{a0}c)")).toEqual([link("b\u{a0}c", "a")]);
  });

  test("holds spaces between `<` and `>`, and no line end", () => {
    expect(inlinesOf("[text](<a file.pdf>)")).toEqual([link("a file.pdf", "text")]);
    expect(inlinesOf("[a](<b)c>)")).toEqual([link("b)c", "a")]);
    expect(inlinesOf("[a](<b", "c>)")).toEqual(inlines("[a](", html("<b\nc>"), ")"));
  });

  test("has a backslash before a `<` or a `>` that is between them", () => {
    expect(inlinesOf("[a](<b\\<c\\>d>)")).toEqual([link("b<c>d", "a")]);
    expectText("[a](<b<1>)", "[a](<b)", "[a](<1>b)");
  });

  test("has parentheses that are balanced, nested up to eight deep, or escaped", () => {
    const nested = (depth: number): string => "(".repeat(depth) + "b" + ")".repeat(depth);
    expect(inlinesOf(`[a](${nested(8)})`)).toEqual([link(nested(8), "a")]);
    expectText(`[a](${nested(9)})`, "[a](b(c)");
    expect(inlinesOf("[a](b\\(c)")).toEqual([link("b(c", "a")]);
    expect(inlinesOf("[a](b(c)(d))")).toEqual([link("b(c)(d)", "a")]);
    expect(inlinesOf("[a](b))")).toEqual(inlines(link("b", "a"), ")"));
  });

  test("may have spaces, tabs and one line end before it and after it", () => {
    expect(inlinesOf("[a]( \t", "  b ", "\t)")).toEqual([link("b", "a")]);
  });

  test("has escapes, and keeps a backslash before anything but punctuation", () => {
    expect(inlinesOf("[a](b\\*c\\d)")).toEqual([link("b*c\\d", "a")]);
  });
});

describe("a title", () => {
  test("is between double quotes, single quotes or parentheses", () => {
    for (const title of ['"c d"', "'c d'", "(c d)"]) {
      expect(inlinesOf(`[a](b ${title})`), title).toEqual([titled(link("b", "a"), "c d")]);
    }
    expect(inlinesOf('![a](asset:b "c")')).toEqual([titled(image("asset:b", "a"), "c")]);
  });

  test("is none if nothing is in it", () => {
    for (const title of ['""', "''", "()"]) {
      expect(inlinesOf(`[a](b ${title})`)[0], title).toEqual(link("b", "a"));
      expect(inlinesOf(`![a](b ${title})`)[0], title).toEqual(image("b", "a"));
    }
    expect(inlinesOf('[a](b " ")')).toEqual([titled(link("b", "a"), " ")]);
  });

  test("comes after a space, a tab or a line end", () => {
    expect(inlinesOf("[a](b", '"c")')).toEqual([titled(link("b", "a"), "c")]);
    expect(inlinesOf('[a](b\t"c"\t)')).toEqual([titled(link("b", "a"), "c")]);
    expect(inlinesOf('[a](<b>"c")')).toEqual(inlines("[a](", html("<b>"), '"c")'));
    expect(inlinesOf('[a](b"c")')).toEqual([link('b"c"', "a")]);
  });

  test("has the marks around it only after a backslash", () => {
    expect(inlinesOf(`[a](b "c \\" ' d")`)).toEqual([titled(link("b", "a"), `c " ' d`)]);
    expect(inlinesOf("[a](b (c \\( d \\)))")).toEqual([titled(link("b", "a"), "c ( d )")]);
    expectText('[a](b "c " d")', "[a](b (c (d)))");
  });

  test("may go over lines, and keeps their line ends", () => {
    expect(inlinesOf('[a](b "c  ', 'd")')).toEqual([titled(link("b", "a"), "c  \nd")]);
  });

  test("has nothing after it but spaces", () => {
    expect(inlinesOf('[a](b "c"  )')).toEqual([titled(link("b", "a"), "c")]);
    expectText('[a](b "c" d)');
  });

  test("needs a target before it, which may be empty between `<` and `>`", () => {
    expect(inlinesOf('[a]("b")')).toEqual([link('"b"', "a")]);
    expect(inlinesOf('[a](<> "b")')).toEqual([titled(link("", "a"), "b")]);
  });
});

describe("an image", () => {
  test("has alternative text without markup", () => {
    expect(inlinesOf("![*a* `b` \\* &amp; :c[d]", "e  ", "![f](g)](asset:h)")).toEqual([
      image("asset:h", "a b * & d e f"),
    ]);
  });

  test("may have no alternative text", () => {
    expect(inlinesOf("![](asset:a)")).toEqual([image("asset:a", "")]);
  });

  test("starts after no backslash", () => {
    expect(inlinesOf("\\![a](b)")).toEqual(inlines("!", link("b", "a")));
    expect(inlinesOf("!\\[a](b)")).toEqual(inlines("![a](b)"));
  });
});

describe("the end of a line", () => {
  test("is a soft break, and the spaces around it are dropped", () => {
    expect(inlinesOf("a ", "   b")).toEqual(inlines("a", soft, "b"));
  });

  test("has no tabs before it, whatever their order with the spaces there", () => {
    for (const end of ["\t", " \t", "\t ", "  \t", "\t \t"]) {
      expect(inlinesOf(`a${end}`, "b"), JSON.stringify(end)).toEqual(inlines("a", soft, "b"));
    }
    expect(inlinesOf("*a*\t", "b")).toEqual(inlines(emph("a"), soft, "b"));
  });

  test("is a hard break after two spaces that stand straight before it, and no tab after them", () => {
    expect(inlinesOf("a\t  ", "b")).toEqual(inlines("a", hard, "b"));
    expect(inlinesOf("a \t   ", "b")).toEqual(inlines("a", hard, "b"));
    expect(inlinesOf("a  \t ", "b")).toEqual(inlines("a", soft, "b"));
  });

  test("keeps the spaces and tabs before the backslash of a hard break", () => {
    expect(inlinesOf("a \t\\", "b")).toEqual(inlines("a \t", hard, "b"));
  });

  test("keeps a space and a tab before it that are written by number", () => {
    expect(inlinesOf("a&#32; \t", "b&#9;", "c")).toEqual(inlines("a ", soft, "b\t", soft, "c"));
  });

  test("is a hard break after a backslash, or after two spaces or more", () => {
    expect(inlinesOf("a\\", "b  ", "c      ", "d")).toEqual(
      inlines("a", hard, "b", hard, "c", hard, "d"),
    );
  });

  test("is no hard break on the last line of a block", () => {
    expect(inlinesOf("a  ")).toEqual(inlines("a"));
    expect(inlinesOf("a\\")).toEqual(inlines("a\\"));
    expect(blocksOf("# a\\")).toEqual([heading(1, 1, "a\\")]);
  });

  test("is no hard break after a backslash that is an escaped one", () => {
    expect(inlinesOf("a\\\\", "b")).toEqual(inlines("a\\", soft, "b"));
  });

  test("may be in any inline that holds others", () => {
    expect(inlinesOf("[a", "b  ", "c](d)")).toEqual([link("d", "a", soft, "b", hard, "c")]);
  });
});

describe("of two inlines that cross", () => {
  test("code, an address and HTML come before all others", () => {
    expect(inlinesOf("*a `b* c`")).toEqual(inlines("*a ", codeSpan("b* c")));
    expect(inlinesOf("[a `b](c)`")).toEqual(inlines("[a ", codeSpan("b](c)")));
    expect(inlinesOf("*a <bc:d*>")).toEqual(inlines("*a ", link("bc:d*", "bc:d*")));
    expect(inlinesOf('[a <b c="](d)">')).toEqual(inlines("[a ", html('<b c="](d)">')));
  });

  test("the one of code, an address and HTML that starts first is read", () => {
    expect(inlinesOf("`a <b c=`d`>")).toEqual(inlines(codeSpan("a <b c="), "d`>"));
    expect(inlinesOf("<ab:`c>`")).toEqual(inlines(link("ab:`c", "ab:`c"), "`"));
  });

  test("a link, an image and a directive come before emphasis and struck text", () => {
    expect(inlinesOf("*a [b*](c)")).toEqual(inlines("*a ", link("c", "b*")));
    expect(inlinesOf("~a :b[c~]")).toEqual(inlines("~a ", named("b", {}, "c~")));
    expect(inlinesOf("*a ![b*](asset:c)")).toEqual(inlines("*a ", image("asset:c", "b*")));
  });
});

describe("what PMD does not have", () => {
  test("is plain text", () => {
    expectText("$a$ $$b$$", "a[^1]", "[^1]: A note.", "==a==", "a^2^");
  });

  test("may still be written as something that it has: a note of one word is a definition", () => {
    expect(blocksOf("a[^1]", "", "[^1]: b")).toEqual([paragraph(1, "a", link("b", "^1"))]);
  });
});
