import type { Inline } from "./tree.ts";

/**
 * What stands in a text for an image, a form field or a page reference, which
 * have no characters of their own (section 2.4).
 */
export const OBJECT = "\u{FFFC}";

/** The inline directives with no text of their own: fields and page references (section 3.4). */
const OBJECTS: ReadonlySet<string> = new Set(["page", "field", "check", "choice"]);

/**
 * The text of a paragraph, a heading or a cell, as the quotes of comments
 * and the rule on hidden text take it (section 2.4 of the specification).
 */
export function textOf(content: readonly Inline[]): string {
  const lines = [""];
  addText(content, lines);
  return lines.map(withSingleSpaces).join("\n");
}

/** Adds what the inlines hold to the last of the lines. A hard break starts another one. */
function addText(content: readonly Inline[], lines: string[]): void {
  for (const inline of content) {
    switch (inline.type) {
      case "text":
      case "code":
        lines[lines.length - 1] += inline.text;
        break;
      case "softbreak":
        lines[lines.length - 1] += " ";
        break;
      case "hardbreak":
        lines.push("");
        break;
      case "image":
        lines[lines.length - 1] += OBJECT;
        break;
      case "directive":
        if (OBJECTS.has(inline.name)) lines[lines.length - 1] += OBJECT;
        else addText(inline.content, lines);
        break;
      case "emph":
      case "strong":
      case "strike":
      case "link":
        addText(inline.content, lines);
        break;
      case "html":
        // HTML is markup, so nothing of it is in the text.
        break;
    }
  }
}

/**
 * The line with every run of spaces, tabs and line ends as one space, and
 * none at its start or its end (section 2.4). The line feed that `&#10;` gives
 * is a line end too. The carriage return that `&#13;` gives is none, and stays.
 * The specification does not say this yet.
 */
function withSingleSpaces(line: string): string {
  const text = line.replace(/[ \t\n]+/g, " ");
  return text.slice(text.startsWith(" ") ? 1 : 0, text.endsWith(" ") ? -1 : undefined);
}
