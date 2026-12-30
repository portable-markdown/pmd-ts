import type { Report } from "../problem.ts";
import { contentOf, type Section } from "./container.ts";
import { quoted } from "../quoted.ts";

/** A line `key: value` of the meta section or the form section. */
export interface Entry {
  key: string;
  value: string;
  /** The line of the file it is on. */
  line: number;
}

/**
 * The entries of a meta section (section 2.1), or of a form section, which is
 * written in the same way (section 2.3). Every line is one, so an empty line
 * is an error too. A line that is none is reported under `code`, and is left
 * out. An entry with a wrong value is kept.
 * The specification does not say this yet.
 */
export function readEntries(
  section: Section | undefined,
  code: "bad-meta" | "bad-form",
  report: Report,
): Entry[] {
  if (!section || section.text === "") return [];
  const entries: Entry[] = [];
  for (const [index, text] of contentOf(section).split("\n").entries()) {
    const line = section.line + 1 + index;
    const entry = readEntry(text);
    if (typeof entry === "string") report(line, code, entry);
    else entries.push({ ...entry, line });
  }
  return entries;
}

/**
 * The entry on a line, or what is wrong with the line. The key is all that
 * comes before the first colon, and the value all that follows it, so there
 * can be no space before the colon and none has to follow it.
 * The specification does not say this yet.
 */
function readEntry(text: string): { key: string; value: string } | string {
  const colon = text.indexOf(":");
  if (colon === -1) {
    return trimmed(text) === ""
      ? "The line is empty, and every line of this section is an entry `key: value`."
      : `The line ${quoted(text)} has no colon, and an entry is written \`key: value\`.`;
  }
  const key = text.slice(0, colon);
  if (!isKey(key)) {
    return `${quoted(key)} is no key: it is written with small letters, digits and hyphens, and a letter comes first.`;
  }
  const value = trimmed(text.slice(colon + 1));
  return value === "" ? `The entry ${quoted(key)} has no value.` : { key, value };
}

/**
 * Whether a text is written as a key of the meta section (section 2.1), and
 * so as the name of a form field (section 3.4): `[a-z][a-z0-9-]*`.
 */
export function isKey(text: string): boolean {
  return /^[a-z]/.test(text) && !/[^a-z0-9-]/.test(text);
}

/**
 * A value is trimmed of the spaces and the tabs at its start and its end, and
 * of no other character that some program counts as white space.
 * The specification does not say this yet.
 */
function trimmed(text: string): string {
  let start = 0;
  let end = text.length;
  while (start < end && isBlank(text[start])) start++;
  while (end > start && isBlank(text[end - 1])) end--;
  return text.slice(start, end);
}

function isBlank(character: string | undefined): boolean {
  return character === " " || character === "\t";
}
