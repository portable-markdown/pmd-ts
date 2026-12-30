// Writes src/data/entities.ts from the list of named characters of the HTML
// Standard, https://html.spec.whatwg.org/entities.json:
//
//     bun tools/entities.ts <entities.json>

const [source] = Bun.argv.slice(2);
if (source === undefined) throw new Error("usage: bun tools/entities.ts <entities.json>");

const listed = (await Bun.file(source).json()) as Record<string, { codepoints: number[] }>;

const entries: string[] = [];
for (const [reference, { codepoints }] of Object.entries(listed)) {
  // The names without a semicolon are for old web pages (section 3.3).
  if (!reference.endsWith(";")) continue;
  const characters = codepoints.map((codepoint) => codepoint.toString(16));
  entries.push(`${reference.slice(1, -1)}:${characters.join("+")}`);
}

/** Puts the entries on lines of at most 100 characters. */
function inLines(words: readonly string[]): string {
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    if (line.length + word.length >= 100) {
      lines.push(line);
      line = "";
    }
    line += line === "" ? word : ` ${word}`;
  }
  return [...lines, line].join("\n");
}

await Bun.write(
  `${import.meta.dir}/../src/data/entities.ts`,
  `// Written by tools/entities.ts. It is not changed by hand.
//
// From the HTML Standard, © WHATWG (Apple, Google, Mozilla, Microsoft). What of
// it is in source code is under the BSD 3-Clause License.

/**
 * The characters that have a name (section 3.3 of the specification): each
 * name, and after a colon the character or the two that it stands for, by
 * their numbers in hexadecimal digits.
 */
export const entities = \`
${inLines(entries)}
\`;
`,
);
console.log(`${entries.length} names`);
