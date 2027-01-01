import { describe, expect, test } from "bun:test";
import { read } from "../../src/index.ts";
import { errorsIn, fileWith, messagesIn } from "./files.ts";

/** The errors of a file with this body, which starts on line 4, and with an asset `logo`. */
function errorsInBody(body: string): string[] {
  return errorsIn(fileWith({ body, after: "%PMD:asset logo image/png base64\n" }));
}

describe("the line of an error", () => {
  test("it is the line of the link, the image or the directive in its paragraph", () => {
    const body = `One [x](a.pmd)
two *[y](b.pmd) and
[z](c.pmd)* three\\
![z](d.png) \`four\` :field{}

- five
  :page{of=none}
  :mark[x]{lang=french}
`;
    expect(errorsInBody(body)).toEqual([
      "4 relative-link",
      "5 relative-link",
      "6 relative-link",
      "7 external-image",
      "7 bad-field",
      "10 unknown-id",
      "11 bad-attribute",
    ]);
  });

  test("a line end in a code span, beside a target and in a title counts", () => {
    expect(errorsInBody("`a\nb` [x](c.pmd)\n[x](c.pmd)\n")).toEqual([
      "5 relative-link",
      "6 relative-link",
    ]);
    expect(errorsInBody("[x](\nc.pmd) [x](c.pmd)\n")).toEqual([
      "4 relative-link",
      "5 relative-link",
    ]);
    expect(errorsInBody('[x](c.pmd "a\nb") [x](c.pmd)\n')).toEqual([
      "4 relative-link",
      "5 relative-link",
    ]);
  });

  test("in a table it is the line of the row, and in a heading that of its text", () => {
    expect(errorsInBody("| A |\n|--|\n| [x](a) |\n| b |\n| [x](a) |\n")).toEqual([
      "6 relative-link",
      "8 relative-link",
    ]);
    expect(errorsInBody("One\n[x](a)\n===\n")).toEqual(["5 relative-link"]);
  });
});

describe("ids (section 4)", () => {
  test("headings, directives, table rows and inline directives can have one", () => {
    const body = `# A {#a}

::: note {#b}
Text with :mark[a word]{#c}.
:::

:: page-break {#d}

| A |
|--|
| 1 | {#e}
`;
    expect(errorsInBody(body)).toEqual([]);
    const links = ["a", "b", "c", "d", "e"].map((id) => `[x](#${id})\n`).join("");
    expect(errorsInBody(`${body}\n${links}`)).toEqual([]);
  });

  test("no two of them share one, whatever they are", () => {
    expect(errorsInBody("# One {#same}\n\n# Two {#same}\n")).toEqual(["6 duplicate-id"]);
    expect(errorsInBody("# One {#same}\n\n:: note {#same}\n")).toEqual(["6 duplicate-id"]);
    expect(errorsInBody("# One {#a}\n\n| A |\n|--|\n| 1 | {#a}\n")).toEqual(["8 duplicate-id"]);
    expect(errorsInBody("# One {#a}\n\nIn :mark[text]{#a}\n")).toEqual(["6 duplicate-id"]);
    expect(errorsInBody(":mark[a]{#a} :mark[b]{#a}\n")).toEqual(["4 duplicate-id"]);
  });

  test("each one after the first is an error, and the case of letters counts", () => {
    expect(errorsInBody("# {#a}\n\n# {#A}\n\n# {#a}\n\n# {#a}\n")).toEqual([
      "8 duplicate-id",
      "10 duplicate-id",
    ]);
  });

  test("they can be of any script, and two of them are compared character by character", () => {
    expect(errorsInBody("[x](#größe) :page{of=größe}\n\n# {#größe}\n")).toEqual([]);
    expect(errorsInBody("# {#größe}\n\n:: note {#größe}\n")).toEqual(["6 duplicate-id"]);
    // The same word, whose second letter is an `o` and an accent.
    const other = "gro\u{308}ße";
    expect(errorsInBody(`# {#größe}\n\n# {#${other}}\n`)).toEqual([]);
    expect(errorsInBody(`[x](#${other})\n\n# {#größe}\n`)).toEqual(["4 unknown-id"]);
    expect(errorsInBody("[x](#gr%C3%B6%C3%9Fe)\n\n# {#größe}\n")).toEqual(["4 unknown-id"]);
  });

  test("the ids of the comments count with those of the body", () => {
    const comment = (id: string) => `::: comment {#${id} by=a}\n:mark[text]{#in}\n:::\n`;
    const body = "# One {#one}\n";
    expect(errorsIn(fileWith({ body, after: `%PMD:comments\n${comment("two")}` }))).toEqual([]);
    expect(errorsIn(fileWith({ body, after: `%PMD:comments\n${comment("one")}` }))).toEqual([
      "6 duplicate-id",
    ]);
    const both = `%PMD:comments\n${comment("two")}\n${comment("three")}`;
    expect(errorsIn(fileWith({ body, after: both }))).toEqual(["11 duplicate-id"]);
  });
});

describe("images and assets (section 4)", () => {
  test("the target of an image is an asset of the file", () => {
    expect(errorsInBody("![Logo](asset:logo)\n")).toEqual([]);
    expect(errorsInBody("![Logo][l]\n\n[l]: asset:logo\n")).toEqual([]);
  });

  test.each(["https://example.com/a.png", "logo", "#logo", "", "data:image/png,x", "asset"])(
    "an image cannot have the target %j",
    (target) => {
      expect(errorsInBody(`# {#logo}\n\n![x](${target})\n`)).toEqual(["6 external-image"]);
    },
  );

  test("no rule says which media type the asset of an image has", () => {
    const after = "%PMD:asset notes text/plain utf8\nNotes\n";
    expect(errorsIn(fileWith({ body: "![x](asset:notes)\n", after }))).toEqual([]);
  });

  test("an asset that is named is in the file, for a link too", () => {
    expect(errorsInBody("![x](asset:chart)\n")).toEqual(["4 unknown-asset"]);
    expect(errorsInBody("![x](asset:)\n")).toEqual(["4 unknown-asset"]);
    expect(errorsInBody("![x](asset:Logo)\n")).toEqual(["4 unknown-asset"]);
    expect(errorsInBody("[x](asset:logo)\n")).toEqual([]);
    expect(errorsInBody("[x](asset:chart)\n")).toEqual(["4 unknown-asset"]);
  });

  test("the case of the letters counts in the id of an asset, and not in `asset:`", () => {
    for (const target of ["ASSET:logo", "Asset:logo", "asseT:logo"]) {
      expect(errorsInBody(`![x](${target}) [x](${target})\n`), target).toEqual([]);
    }
    expect(errorsInBody("![x](ASSET:Logo)\n[x](ASSET:Logo)\n")).toEqual([
      "4 unknown-asset",
      "5 unknown-asset",
    ]);
    expect(read(fileWith({ body: "[x](ASSET:a)\n" })).document?.body).toEqual([
      {
        type: "paragraph",
        line: 4,
        content: [{ type: "link", target: "ASSET:a", content: [{ type: "text", text: "x" }] }],
      },
    ]);
  });

  test("a link around an image and an image in a cell are looked at too", () => {
    expect(errorsInBody("[![x](a.png)](b.html)\n")).toEqual([
      "4 relative-link",
      "4 external-image",
    ]);
    expect(errorsInBody("| A |\n|--|\n| ![x](a.png) |\n")).toEqual(["6 external-image"]);
  });
});

describe("links (section 4)", () => {
  test("a link to a place names an id of the body, before the link or after it", () => {
    expect(errorsInBody("[x](#a)\n\n# {#a}\n\n[x](#a)\n")).toEqual([]);
    expect(errorsInBody("[x](#b)\n\n# {#a}\n")).toEqual(["4 unknown-id"]);
    expect(errorsInBody("[x](#A)\n\n# {#a}\n")).toEqual(["4 unknown-id"]);
    expect(errorsInBody("[x](#)\n")).toEqual(["4 unknown-id"]);
  });

  test.each([
    "https://example.org/",
    "mailto:a@example.org",
    "tel:+123",
    "HTTP://example.org",
    "a+b-c.1:x",
    "x:",
    "assets:logo",
  ])("%s has a scheme", (target) => {
    expect(errorsInBody(`[x](${target})\n`)).toEqual([]);
  });

  test.each([
    "other.pmd",
    "",
    "/a",
    "//example.org",
    "www.example.org",
    "?a:b",
    "a/b:c",
    ":a",
    "1a:b",
    "é:b",
  ])("%j has no scheme", (target) => {
    expect(errorsInBody(`[x](${target})\n`)).toEqual(["4 relative-link"]);
  });

  test("an address between `<` and `>` has a scheme", () => {
    expect(errorsInBody("<https://example.org/> <name@example.org>\n")).toEqual([]);
  });

  test("every link that names a definition has its target", () => {
    expect(errorsInBody("[a]\n[b][a]\n\n[a][]\n\n[a]: other.pmd\n")).toEqual([
      "4 relative-link",
      "5 relative-link",
      "7 relative-link",
    ]);
  });

  test("the links and the images of a comment are checked, against the ids of the body", () => {
    const comment =
      "::: comment {#c by=a}\n[x](#a) [x](#c) [x](y.pmd) ![x](y.png) ![x](asset:z)\n:::\n";
    expect(errorsIn(fileWith({ body: "# {#a}\n", after: `%PMD:comments\n${comment}` }))).toEqual([
      "7 unknown-id",
      "7 relative-link",
      "7 external-image",
      "7 unknown-asset",
    ]);
  });

  test("a long target is cut in the message", () => {
    const [message = ""] = messagesIn(fileWith({ body: `[x](${"a".repeat(5000)})\n` }));
    expect(message).toContain(`\`${"a".repeat(60)}…\``);
    expect(message.length).toBeLessThan(250);
  });
});

describe("the language of an element (section 3.2)", () => {
  test("it is a language tag on every element that has an attribute block", () => {
    const body = (lang: string) => `# A {lang=${lang}}

::: quote {lang=${lang}}
Longtemps, :span[je me suis]{lang=${lang}} couché.
:::

:: note {lang=${lang}}

| A |
|--|
| 1 | {lang=${lang}}
`;
    expect(errorsInBody(body("fr"))).toEqual([]);
    expect(errorsInBody(body("french"))).toEqual([
      "4 bad-attribute",
      "6 bad-attribute",
      "7 bad-attribute",
      "10 bad-attribute",
      "14 bad-attribute",
    ]);
  });

  test("it is checked in a comment too", () => {
    const after = "%PMD:comments\n:: comment {by=a lang=x}\n";
    expect(errorsIn(fileWith({ after }))).toEqual(["5 bad-attribute"]);
  });

  test("a `column` line has none and no id, and that is all that is wrong with one that has", () => {
    const table = (column: string) => `# {#a}

::: table
:: column {${column}}

| A |
|--|
| 1 |
:::
`;
    expect(errorsInBody(table("name=a"))).toEqual([]);
    expect(errorsInBody(table("#a"))).toEqual(["7 bad-column"]);
    expect(errorsInBody(table("lang=french"))).toEqual(["7 bad-column"]);
    expect(errorsInBody(`${table("#b")}\n[to the column](#b)\n`)).toEqual([
      "7 bad-column",
      "14 unknown-id",
    ]);
    expect(errorsInBody(":: column {#a}\n\n:: column {#a lang=french}\n")).toEqual([
      "6 duplicate-id",
      "6 bad-attribute",
    ]);
  });

  test("no other attribute has a meaning everywhere", () => {
    expect(errorsInBody("# A {language=french date=today name=A}\n")).toEqual([]);
  });
});

describe("the keys `id` and `class` (section 3.2)", () => {
  /** A body with this attribute block on every element that can have one. */
  const withOnEach = (block: string) => `# A ${block}

::: quote ${block}
Longtemps, :span[je me suis]${block} couché.
:::

:: note ${block}

| A |
|--|
| 1 | ${block}
`;
  const onEach = ["4", "6", "7", "10", "14"].map((line) => `${line} bad-attribute`);

  test("give an id and classes like any others", () => {
    expect(errorsInBody("[x](#a) :page{of=a}\n\n# {id=a class='b c'}\n")).toEqual([]);
    expect(errorsInBody("# {id=a}\n\n# {#a}\n")).toEqual(["6 duplicate-id"]);
    expect(errorsInBody(withOnEach("{class='a b'}"))).toEqual([]);
    const after = "%PMD:comments\n:: comment {id=c by=a}\n\n::: comment {re=c by=b}\nYes.\n:::\n";
    expect(errorsIn(fileWith({ after }))).toEqual([]);
  });

  test("are an error on every element if they say anything else", () => {
    expect(errorsInBody(withOnEach('{id="a b"}'))).toEqual(onEach);
    expect(errorsInBody(withOnEach('{id=""}'))).toEqual(onEach);
    expect(errorsInBody(withOnEach('{class="a, b"}'))).toEqual(onEach);
  });

  test("do not give a second id to a block that has one", () => {
    expect(errorsInBody("# {#a id=a}\n")).toEqual(["4 bad-attribute"]);
    expect(errorsInBody("[x](#a)\n\n# {id=b #a}\n")).toEqual(["6 bad-attribute"]);
    expect(errorsInBody("[x](#b)\n\n# {id=b #a}\n")).toEqual(["4 unknown-id", "6 bad-attribute"]);
  });

  test("have messages that say how they are written", () => {
    expect(messagesIn(fileWith({ body: '# {id="a b" class="a,b"}\n' }))).toEqual([
      "`a b` is no id: one is made of letters, digits, `_`, `:` and `-`, as in `id=results`.",
      '`a,b` are no classes: each is made of letters, digits, `_`, `:` and `-`, and spaces stand between them, as in `class="wide framed"`.',
    ]);
    expect(messagesIn(fileWith({ body: "# {#a id=b}\n" }))).toEqual([
      "An element has one id, and this one has `#a` and the attribute `id` as well.",
    ]);
  });

  test("give a `column` line classes, and no id that it cannot have", () => {
    const table = (column: string) =>
      `::: table\n:: column {${column}}\n\n| A |\n|--|\n| 1 |\n:::\n`;
    expect(errorsInBody(table("class='a b'"))).toEqual([]);
    expect(errorsInBody(table("class='a,b'"))).toEqual(["5 bad-attribute"]);
    for (const id of ["id=a", "#a id=a", "id='a b'"]) {
      expect(errorsInBody(table(id)), id).toEqual(["5 bad-column"]);
    }
  });
});

describe("page references (sections 3.4 and 4)", () => {
  test("one names an id of the body, before it or after it", () => {
    expect(errorsInBody("See page :page{of=results}.\n\n# Results {#results}\n")).toEqual([]);
    expect(errorsInBody("See page :page{of=results}.\n")).toEqual(["4 unknown-id"]);
    expect(errorsInBody('See page :page{of=""}.\n')).toEqual(["4 unknown-id"]);
  });

  test("one has an `of` attribute and no content", () => {
    expect(errorsInBody("# {#a}\n\n:page[12]{of=a}\n")).toEqual(["6 bad-directive"]);
    expect(errorsInBody(":page{#a}\n")).toEqual(["4 bad-directive"]);
    expect(errorsInBody(":page[12]\n")).toEqual(["4 bad-directive", "4 bad-directive"]);
  });

  test("brackets with nothing in them are no content", () => {
    expect(errorsInBody("# {#a}\n\n:page[]{of=a}\n")).toEqual([]);
    expect(errorsInBody("# {#a}\n\n:page[ ]{of=a}\n")).toEqual(["6 bad-directive"]);
  });

  test("a block directive of that name has no meaning", () => {
    expect(errorsInBody(":: page\n\n::: page {of=nothing}\n12\n:::\n")).toEqual([]);
  });
});
