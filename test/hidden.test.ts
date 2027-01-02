import { describe, expect, test } from "bun:test";
import { readBody } from "../src/body.ts";
import { invisible } from "../src/data/invisible.ts";
import { checkBlocksForHiddenText, checkSourceForHiddenText } from "../src/hidden.ts";
import type { Problem } from "../src/problem.ts";
import type { Block, Inline } from "../src/tree.ts";

const space = "\u{200B}"; // The zero width space.
const england = "\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}";

/** The emoji of a flag whose tag characters stand for these ASCII characters. */
function flag(letters: string): string {
  return `\u{1F3F4}${tags(letters)}\u{E007F}`;
}

function tags(ascii: string): string {
  return [...ascii].map((letter) => String.fromCodePoint(0xe0000 + letter.charCodeAt(0))).join("");
}

/** The lines on which a file has hidden text as it is written. */
function linesIn(source: string): number[] {
  const lines: number[] = [];
  checkSourceForHiddenText(source, (line, code) => {
    expect(code).toBe("hidden-text");
    lines.push(line);
  });
  return lines;
}

/** What is wrong with the text of blocks that is not written so in the file. */
function problemsIn(...blocks: Block[]): Problem[] {
  const problems: Problem[] = [];
  const report = (line: number, code: Problem["code"], message: string): void => {
    problems.push({ line, code, message });
  };
  checkBlocksForHiddenText(blocks, new Set(), report);
  return problems;
}

/** The lines of all errors for hidden text in a body: as it is written, and as it is read. */
function linesInBoth(body: string): number[] {
  const lines: number[] = [];
  const report = (line: number): void => {
    lines.push(line);
  };
  const written = checkSourceForHiddenText(body, report);
  checkBlocksForHiddenText(
    readBody(body, 1, () => {}),
    written,
    report,
  );
  return lines;
}

function paragraph(line: number, ...content: Inline[]): Block {
  return { type: "paragraph", line, content };
}

function text(value: string): Inline {
  return { type: "text", text: value };
}

describe("invisible characters in the file as it is written", () => {
  test("one or two in a row are no hidden text, and three are", () => {
    expect(linesIn(`a${space}b`)).toEqual([]);
    expect(linesIn(`a${space.repeat(2)}b`)).toEqual([]);
    expect(linesIn(`a${space.repeat(3)}b`)).toEqual([1]);
  });

  test("a longer row is one error", () => {
    expect(linesIn(`a${space.repeat(100)}b`)).toEqual([1]);
  });

  test("they need not be the same character", () => {
    expect(linesIn("a\u{AD}\u{2060}\u{FE0F}b")).toEqual([1]);
  });

  test("a character that is seen parts a row", () => {
    expect(linesIn(`${space.repeat(2)}a${space.repeat(2)}`)).toEqual([]);
    expect(linesIn(`${space.repeat(2)} ${space.repeat(2)}`)).toEqual([]);
  });

  test("the end of a line parts a row", () => {
    expect(linesIn(`${space.repeat(2)}\n${space.repeat(2)}`)).toEqual([]);
  });

  test("the marks of direction are not invisible characters", () => {
    expect(linesIn("\u{200E}\u{200F}\u{061C}\u{202A}\u{202E}\u{2066}\u{2069}")).toEqual([]);
    expect(linesIn(`${space.repeat(2)}\u{200E}${space.repeat(2)}`)).toEqual([]);
  });

  test("an emoji that needs two in a row is no hidden text", () => {
    // A heart on fire: a heart, U+FE0F, U+200D and a fire.
    expect(linesIn("\u{2764}\u{FE0F}\u{200D}\u{1F525}")).toEqual([]);
  });

  test("each row is reported on its line", () => {
    const row = space.repeat(3);
    expect(linesIn(`%PMD-0.1\n${row}\n\na${row}b${row}\n${row}`)).toEqual([2, 4, 4, 5]);
  });

  test("the message says how many there are", () => {
    const messages: string[] = [];
    checkSourceForHiddenText(space.repeat(5), (_line, _code, message) => messages.push(message));
    expect(messages).toEqual([
      "This line has 5 invisible characters in a row, which a program reads and a person does not see.",
    ]);
  });
});

describe("tag characters", () => {
  test("one alone is hidden text, whichever it is", () => {
    for (const tag of ["\u{E0000}", "\u{E0001}", "\u{E0020}", "\u{E0061}", "\u{E007F}"]) {
      expect(linesIn(`a${tag}b`)).toEqual([1]);
    }
  });

  test("the character after the last of them is an invisible character like others", () => {
    expect(linesIn("a\u{E0080}b")).toEqual([]);
    expect(linesIn("a\u{E0080}\u{E0080}\u{E0080}b")).toEqual([1]);
  });

  test("the emoji of a flag may hold them", () => {
    expect(linesIn(`The flag of England: ${england}`)).toEqual([]);
    expect(linesIn(`${england}${england}`)).toEqual([]);
    expect(linesIn(flag("us1"))).toEqual([]);
  });

  test("a flag has three to seven of them before the one that ends it", () => {
    expect(linesIn(flag("ab"))).toEqual([1]);
    expect(linesIn(flag("abc"))).toEqual([]);
    expect(linesIn(flag("abcdefg"))).toEqual([]);
    expect(linesIn(flag("abcdefgh"))).toEqual([1]);
  });

  test("those of a flag stand for small letters and digits", () => {
    expect(linesIn(flag("abC"))).toEqual([1]);
    expect(linesIn(flag("ab-c"))).toEqual([1]);
    expect(linesIn(flag("ab c"))).toEqual([1]);
  });

  test("a flag starts with U+1F3F4 and ends with U+E007F", () => {
    expect(linesIn(`${tags("gbeng")}\u{E007F}`)).toEqual([1]);
    expect(linesIn(`\u{1F3F4}${tags("gbeng")}`)).toEqual([1]);
    expect(linesIn(`\u{1F3F4}${space}${tags("gbeng")}\u{E007F}`)).toEqual([1]);
    expect(linesIn(`${england}${tags("gbeng")}\u{E007F}`)).toEqual([1]);
  });

  test("those of a flag do not count as invisible, and the flag parts a row", () => {
    expect(linesIn(`${space.repeat(2)}${england}${space.repeat(2)}`)).toEqual([]);
    expect(linesIn(`${england}${space.repeat(3)}`)).toEqual([1]);
  });
});

describe("control characters", () => {
  test("one alone is hidden text, whichever it is but the tab and the line feed", () => {
    const codes = Array.from({ length: 0x100 }, (_, code) => code);
    const isHidden = (code: number): boolean =>
      linesIn(`a${String.fromCharCode(code)}b`).length > 0;
    // A carriage return is an error of its own, `carriage-return`.
    expect(codes.filter((code) => code < 0x20 && !isHidden(code))).toEqual([0x09, 0x0a, 0x0d]);
    expect(codes.filter((code) => code >= 0x20 && isHidden(code))).toEqual(
      codes.filter((code) => code >= 0x7f && code <= 0x9f),
    );
  });

  test("each is reported on its line", () => {
    expect(linesIn("a\bb\n\n\0c\td\u0085")).toEqual([1, 3, 3]);
  });

  test("they are not invisible characters, and part a row of those", () => {
    expect(linesIn(`a${space.repeat(2)}\b${space.repeat(2)}b`)).toEqual([1]);
    expect(linesIn(`a${space.repeat(3)}\b${space.repeat(3)}b`)).toEqual([1, 1, 1]);
  });

  test("the message says what it is", () => {
    const messages: string[] = [];
    checkSourceForHiddenText("a\u001Bb", (_line, _code, message) => messages.push(message));
    expect(messages).toEqual([
      "This line has a control character, which a program reads and a person does not see.",
    ]);
  });
});

describe("the text of the blocks as it is read", () => {
  const hidden = text(`a${space.repeat(3)}b`);

  test("a paragraph, a heading and a cell may not have hidden text", () => {
    expect(problemsIn(paragraph(3, hidden))).toEqual([
      {
        line: 3,
        code: "hidden-text",
        message:
          "The text of this paragraph has 3 invisible characters in a row, which a program reads and a person does not see.",
      },
    ]);
    expect(problemsIn({ type: "heading", level: 1, line: 4, content: [hidden] })).toHaveLength(1);
    const table: Block = {
      type: "table",
      line: 5,
      align: ["none"],
      head: [{ line: 5, cells: [[hidden]] }],
      rows: [
        { line: 7, cells: [[text("a")]] },
        { line: 8, cells: [[hidden]] },
      ],
    };
    expect(problemsIn(table).map(({ line }) => line)).toEqual([5, 8]);
  });

  test("text without any is no error, and two in a row are none", () => {
    expect(problemsIn(paragraph(1, text(`a${space.repeat(2)}b`), text(england)))).toEqual([]);
  });

  test("no markup parts one character from the next", () => {
    const content: Inline[] = [
      { type: "emph", content: [text(space)] },
      { type: "code", text: space },
      { type: "strong", content: [{ type: "link", target: "#a", content: [text(space)] }] },
    ];
    expect(problemsIn(paragraph(1, ...content))).toHaveLength(1);
  });

  test("an image, a form field and a page reference part them", () => {
    const two = text(space.repeat(2));
    const parts: Inline[] = [
      { type: "image", target: "asset:a", alt: "" },
      { type: "directive", name: "field", attrs: { name: "a" }, content: [] },
      { type: "directive", name: "page", attrs: { of: "a" }, content: [] },
      { type: "softbreak" },
      { type: "hardbreak" },
    ];
    for (const part of parts) expect(problemsIn(paragraph(1, two, part, two))).toEqual([]);
  });

  test("the target and the title of a link or an image have none", () => {
    const target = `https://example.org/${space.repeat(3)}`;
    const title = tags("read this");
    expect(problemsIn(paragraph(1, { type: "link", target, content: [] }))).toHaveLength(1);
    expect(problemsIn(paragraph(1, { type: "image", target, alt: "" }))).toHaveLength(1);
    expect(
      problemsIn(paragraph(1, { type: "link", target: "#a", title, content: [] })),
    ).toHaveLength(1);
    expect(
      problemsIn(paragraph(1, { type: "image", target: "asset:a", title, alt: "" })),
    ).toHaveLength(1);
  });

  test("the alternative text of an image has none", () => {
    const alt = `A chart${space.repeat(3)}`;
    expect(problemsIn(paragraph(1, { type: "image", target: "asset:a", alt }))).toHaveLength(1);
  });

  test("the info string of a code block has none", () => {
    const info = `sh${space.repeat(3)}`;
    expect(problemsIn({ type: "code", line: 2, info, text: "" })).toHaveLength(1);
    // The text of a code block is read as it is written, where the rule for the file finds it.
    expect(problemsIn({ type: "code", line: 2, info: "", text: info })).toEqual([]);
  });

  test("the value of an attribute has none, whatever has the attribute", () => {
    const attrs = { note: `a${space.repeat(3)}b` };
    const message =
      "The value of `note` has 3 invisible characters in a row, which a program reads and a person does not see.";
    const problemOn = (line: number) => [{ line, code: "hidden-text", message }];
    const rowWith = (line: number) => ({ line, cells: [[text("a")]], attrs });
    const elements: Block[] = [
      { type: "heading", level: 1, line: 1, content: [], attrs },
      { type: "directive", name: "column", line: 1, attrs, children: [] },
      { type: "table", line: 1, align: ["none"], head: [rowWith(1)], rows: [] },
      paragraph(1, { type: "directive", name: "mark", attrs, content: [] }),
    ];
    for (const element of elements) expect(problemsIn(element)).toEqual(problemOn(1));
    const table: Block = {
      type: "table",
      line: 1,
      align: ["none"],
      head: [{ line: 1, cells: [[text("a")]] }],
      rows: [rowWith(3)],
    };
    expect(problemsIn(table)).toEqual(problemOn(3));
  });

  test("blocks in other blocks are looked at too", () => {
    const quote: Block = { type: "quote", line: 1, children: [paragraph(1, hidden)] };
    const note: Block = { type: "directive", name: "note", line: 2, children: [quote] };
    const list: Block = { type: "list", ordered: false, line: 2, items: [[note], [quote]] };
    expect(problemsIn(list)).toHaveLength(2);
  });

  test("each stretch in a text is an error", () => {
    const content = [text(`a${space.repeat(3)}b`), text(`c${space.repeat(4)}d`)];
    const messages = problemsIn(paragraph(1, ...content)).map(({ message }) => message);
    expect(messages).toHaveLength(2);
    expect(messages[0]).toContain("has 3 invisible characters");
    expect(messages[1]).toContain("has 4 invisible characters");
  });

  test("a place that joins a cell has no text", () => {
    const table: Block = {
      type: "table",
      line: 1,
      align: ["none", "none"],
      head: [{ line: 1, cells: [[text("a")], { join: "before" }] }],
      rows: [],
    };
    expect(problemsIn(table)).toEqual([]);
  });
});

describe("invisible characters that are written as character references", () => {
  const three = "&#x200B;&#8203;&ZeroWidthSpace;";
  const linesInBody = (source: string): number[] => {
    // The file as it is written has none, so that only the text as it is read can tell.
    expect(linesIn(source)).toEqual([]);
    return problemsIn(...readBody(source, 1, () => {})).map(({ line }) => line);
  };

  test("are found in the text of paragraphs, headings and cells", () => {
    expect(linesInBody(`a${three}b\n`)).toEqual([1]);
    expect(linesInBody(`# a${three}b\n`)).toEqual([1]);
    expect(linesInBody(`- > a${three}b\n`)).toEqual([1]);
    expect(linesInBody(`| a |\n|--|\n| 1 |\n| ${three} |\n`)).toEqual([4]);
    expect(linesInBody("a&shy;&#x2060;&zwj;b\n")).toEqual([1]);
    expect(linesInBody("&#x200B;&#x200B;\n")).toEqual([]);
  });

  test("are in a row whatever markup is between them", () => {
    expect(linesInBody("a&#x200B;**&#x200B;**~~&#x200B;~~\n")).toEqual([1]);
    // Before a letter, these tildes strike nothing out and are text.
    expect(linesInBody("a&#x200B;**&#x200B;**~~&#x200B;~~b\n")).toEqual([]);
    expect(linesInBody("a&#x200B;[&#x200B;](#a):mark[&#x200B;]b\n")).toEqual([1]);
    expect(linesInBody("&#x200B;&#x200B;![](asset:a)&#x200B;&#x200B;\n")).toEqual([]);
    expect(linesInBody("&#x200B;&#x200B;\n&#x200B;&#x200B;\n")).toEqual([]);
    expect(linesInBody("| &#x200B;&#x200B; | &#x200B;&#x200B; |\n|--|--|\n")).toEqual([]);
  });

  test("are found in the values of attributes", () => {
    for (const block of [`{a=${three}}`, `{a="b${three}c"}`, `{.a b='${three}'}`]) {
      expect(linesInBody(`# a ${block}\n`), block).toEqual([1]);
      expect(linesInBody(`::: a ${block}\n:::\n`), block).toEqual([1]);
      expect(linesInBody(`:: a ${block}\n`), block).toEqual([1]);
      expect(linesInBody(`| a |\n|--|\n| 1 | ${block}\n`), block).toEqual([3]);
      expect(linesInBody(`- a :b${block}\n`), block).toEqual([1]);
    }
    expect(linesInBody('::: table\n:: column {unit="&#x200B;&#x200B;"}\n:::\n')).toEqual([]);
    expect(linesInBody(`::: table\n:: column {unit="${three}"}\n:::\n`)).toEqual([2]);
  });

  test("are found in targets, titles, alternative texts and info strings", () => {
    expect(linesInBody(`[a](https://example.org/${three})\n`)).toEqual([1]);
    expect(linesInBody(`[a](#b "${three}")\n`)).toEqual([1]);
    expect(linesInBody(`[a]\n\n[a]: #b "${three}"\n`)).toEqual([1]);
    expect(linesInBody(`![a${three}b](asset:a)\n`)).toEqual([1]);
    expect(linesInBody(`\`\`\`sh${three}\ntext\n\`\`\`\n`)).toEqual([1]);
    expect(linesInBody("&#x1F3F4;&#xE0067;&#xE0062;&#xE0065;&#xE007F;\n")).toEqual([]);
    expect(linesInBody("&#xE0067;\n")).toEqual([1]);
  });

  test("are what they look like in code, where there are no references", () => {
    expect(linesInBody(`\`${three}\`\n\n    ${three}\n`)).toEqual([]);
  });
});

describe("control characters that are written as character references", () => {
  test("are found wherever invisible characters are", () => {
    for (const reference of ["&#8;", "&#x1B;", "&#127;", "&#x9F;", "&#13;"]) {
      const places = [
        `a${reference}b`,
        `# a${reference}b`,
        `| a${reference}b |\n|--|`,
        `[a](#b${reference})`,
        `[a](#b "c${reference}")`,
        `![a${reference}b](asset:c)`,
        `\`\`\`sh${reference}\n\`\`\``,
        `# a {b=${reference}}`,
        `:: a {b="${reference}"}`,
        `| a | {b='${reference}'}\n|--|`,
        `a :b{c=${reference}}`,
      ];
      for (const place of places) expect(linesInBoth(place), place).toEqual([1]);
    }
  });

  test("are none for a tab, a line feed and U+0000, which is read as U+FFFD", () => {
    expect(linesInBoth('a&#9;b&#10;c&#0;d [e](#f&#9;&#10;&#0; "g&#9;&#10;&#0;")')).toEqual([]);
  });

  test("are what they look like in code, where there are no references", () => {
    expect(linesInBoth("`&#8;`\n\n    &#8;\n")).toEqual([]);
  });
});

describe("one place with hidden text is one error", () => {
  const three = space.repeat(3);
  const byNumber = "&#x200B;".repeat(3);

  test.each([three, "\b", "\u009F", "\0"])(
    "on its own line, if the file has %j as it is read",
    (row) => {
      const places = [
        `a\nb${row}c`,
        `# a\n# b${row}c`,
        `| a |\n| b${row} |\n|--|`,
        `[a\nb${row}](#c)`,
        `[a\nb](#c${row})`,
        `[a\nb](<#c${row}>)`,
        `[a\nb](#c "${row}")`,
        `![a\nb${row}](asset:c)`,
        `a\n:b{c=${row}}`,
        `a\n:: b {c="${row}"}`,
        `text\n\`\`\`sh${row}\n\`\`\``,
        `text\n\`a${row}b\``,
      ];
      for (const place of places) expect(linesInBoth(place), place).toEqual([2]);
    },
  );

  test("and none at all for a carriage return, which has its own error", () => {
    expect(linesInBoth('a\rb [c\r\r](#d "\r")')).toEqual([]);
  });

  test("on the line of its definition, however many links name that", () => {
    const links = "[a] [b][a]\n\n![a]\n\n";
    expect(linesInBoth(`${links}[a]: https://example.org/${three}\n`)).toEqual([5]);
    expect(linesInBoth(`${links}[a]: #b "${three}"\n`)).toEqual([5]);
  });

  test("on the line of the block, if a character is written by its number", () => {
    expect(linesInBoth(`a\nb${byNumber}c`)).toEqual([1]);
    expect(linesInBoth(`a\nb${space}&#x200B;${space}c`)).toEqual([1]);
    expect(linesInBoth(`| a |\n|--|\n| ${byNumber} |`)).toEqual([3]);
  });

  test("on the line of the block, if there is markup between two characters", () => {
    expect(linesInBoth(`a\nb${space}*${space}${space}c*`)).toEqual([1]);
    // Three of the four are written in a row, and that is another place.
    expect(linesInBoth(`a\nb${three}*${space}c*`)).toEqual([2, 1]);
  });

  test("on the line of the first link, if the definition has it by its number", () => {
    const links = "a\n[a] [b][a]\n\n![a]\n\n";
    expect(linesInBoth(`${links}[a]: https://example.org/${byNumber}\n`)).toEqual([2]);
    expect(linesInBoth(`${links}[a]: #b "${byNumber}"\n`)).toEqual([2]);
    // The alternative text is that of each image itself.
    expect(linesInBoth(`![${byNumber}](#a)\n![${byNumber}](#a)\n`)).toEqual([1, 2]);
  });

  test("on the line of the block, if an address has it by its number", () => {
    // It is the text and the target of its link, and one place in the file.
    expect(linesInBoth(`a\n<bc:${byNumber}>`)).toEqual([1]);
    expect(linesInBoth(`a\n<bc:&#8;>\n[b](c:${byNumber})`)).toEqual([1, 3]);
  });

  test("and another place in the same block is another error", () => {
    const four = "&#x200B;".repeat(4);
    expect(linesInBoth(`a${three}b\nc${four}d${three}e`)).toEqual([1, 2, 1]);
  });
});

describe("the table of invisible characters", () => {
  const isListed = (character: number): boolean =>
    invisible.some(([first, last]) => character >= first && character <= last);

  test("has the 4,174 that Unicode 16.0.0 ignores by default, but the 12 of direction", () => {
    const count = invisible.reduce((sum, [first, last]) => sum + last - first + 1, 0);
    expect(count).toBe(4174 - 12);
  });

  test("has its ranges in order", () => {
    const bounds = invisible.flat();
    expect(bounds).toEqual(bounds.toSorted((a, b) => a - b));
  });

  test("has the characters that are not seen, and no others", () => {
    for (const character of [0xad, 0x34f, 0x3164, 0x200b, 0x200d, 0x2060, 0xfe0f, 0xfeff]) {
      expect(isListed(character)).toBe(true);
    }
    for (const character of [0x20, 0xa0, 0x200e, 0x202a, 0x2028, 0x2069, 0x3000, 0xfffc]) {
      expect(isListed(character)).toBe(false);
    }
  });
});

test("many links can share one long target and one long title", () => {
  const many = 100_000;
  const links = "[a] ![a]\n".repeat(many);
  const text = `${links}\n[a]: ${"b".repeat(5 * many)} "${"c".repeat(5 * many)}${space.repeat(3)}"\n`;
  const blocks = readBody(text, 1, () => {});
  const start = performance.now();
  expect(problemsIn(...blocks)).toHaveLength(1);
  expect(performance.now() - start).toBeLessThan(3000);
});

test("a long line full of hidden text takes no longer than its length", () => {
  const start = performance.now();
  expect(linesIn(`\u{1F3F4}${tags("abcd")}`.repeat(100_000))).toHaveLength(100_000);
  expect(linesIn(space.repeat(1_000_000))).toEqual([1]);
  expect(performance.now() - start).toBeLessThan(2000);
});
