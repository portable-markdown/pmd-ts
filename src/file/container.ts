import { hasHiddenText } from "../hidden.ts";
import type { Report } from "../problem.ts";
import { quoted } from "../quoted.ts";

/** A section of a file: a marker, and the lines up to the next one (section 2). */
export interface Section {
  name: string;
  /**
   * What follows the name on the line of the marker, from the space or the tab
   * that ends the name. It is empty if the marker is the name alone.
   */
  rest: string;
  /** The line of the marker. */
  line: number;
  /** The lines after the marker, each with the line feed that ends it. */
  text: string;
}

const HEADER = "%PMD-";
const MARKER = "%PMD:";

/** The version that this reader knows. */
const VERSION = "0.1";

/** The sections in the order in which they stand (section 2). */
const ORDER = ["meta", "body", "style", "asset", "layout", "form", "comments", "signature", "end"];

/** The sections that a file starts with. It cannot be without either of them (section 2). */
const FIRST = ["meta", "body"];

/** The sections whose markers can say more than a name (section 2). */
const WITH_ARGUMENTS = ["asset", "signature"];

/**
 * What a section holds: its lines, with a line feed between two of them. The
 * line feed that ends the last line is no part of it, so an asset that ends
 * with a line feed has an empty line at its end.
 * The specification does not say this yet.
 */
export function contentOf({ text }: Section): string {
  return text.endsWith("\n") ? text.slice(0, -1) : text;
}

/**
 * The arguments of a marker, which has one space before each of them and
 * nothing after the last (section 2). It has none if it is a name alone, and
 * nobody can tell them if it is written in any other way.
 */
export function argumentsOf({ rest }: Section): string[] | undefined {
  const [before, ...given] = rest.split(" ");
  return before === "" && !given.includes("") ? given : undefined;
}

/**
 * The version that the first line gives (section 2), such as `0.1`. It is
 * empty if the line gives none. A file of a version that the reader does not
 * know is an error, and is read by the rules of the one it knows.
 */
export function readVersion(source: string, report: Report): string {
  const first = source.slice(0, endOfLine(source, 0));
  const isMeant = isMeantAsFirstLine(source);
  // Hidden text and a carriage return in the line have their error, and one fault is one error.
  if (isMeant && hasHiddenText(first)) return "";
  const version = isMeant ? first.slice(HEADER.length) : "";
  if (!isVersion(version)) {
    report(
      1,
      "bad-header",
      `The first line of a PMD file is \`${HEADER}${VERSION}\` and nothing else.`,
    );
    return "";
  }
  if (version !== VERSION) {
    report(
      1,
      "unsupported-version",
      `The file is written in version ${quoted(version)} of PMD, and this reader knows version \`${VERSION}\`.`,
    );
  }
  return version;
}

/** Whether a file starts as a PMD file does, even if the rest of its first line is wrong. */
export function isMeantAsFirstLine(source: string): boolean {
  return source.startsWith(HEADER);
}

/**
 * Whether a text is a major and a minor version with a point between them.
 * Each is one digit or more, and a version is compared as it is written, so
 * `00.1` is another one than `0.1`.
 * The specification does not say this yet.
 */
function isVersion(text: string): boolean {
  const numbers = text.split(".");
  return numbers.length === 2 && numbers.every((digits) => digits && !/[^0-9]/.test(digits));
}

/**
 * The sections of a file, by the lines that begin with `%PMD:` (section 2).
 * The first section `end` is the last one: its text is all that follows it,
 * and a marker in there starts no section.
 */
export function splitSections(source: string): Section[] {
  const sections: Section[] = [];
  let line = 1;
  let start = 0;
  // A file whose first line is missing starts with a marker.
  let next = source.startsWith(MARKER) ? 0 : nextMarker(source, 0);
  while (next < source.length) {
    line += countLineFeeds(source, start, next);
    start = next;
    const end = endOfLine(source, start);
    const [name, rest] = splitMarker(source.slice(start + MARKER.length, end));
    next = name === "end" ? source.length : nextMarker(source, end);
    sections.push({ name, rest, line, text: source.slice(end + 1, next) });
  }
  return sections;
}

/**
 * The name in a marker, and what follows it. A tab ends the name as a space
 * does, so that the error is about what follows and not about an unknown section.
 */
function splitMarker(marker: string): [name: string, rest: string] {
  const end = marker.search(/[ \t]/);
  return end === -1 ? [marker, ""] : [marker.slice(0, end), marker.slice(end)];
}

/** Where the next line starts that is a marker, or where the source ends. */
function nextMarker(source: string, from: number): number {
  const found = source.indexOf(`\n${MARKER}`, from);
  return found === -1 ? source.length : found + 1;
}

function endOfLine(source: string, from: number): number {
  const found = source.indexOf("\n", from);
  return found === -1 ? source.length : found;
}

function countLineFeeds(source: string, from: number, to: number): number {
  let count = 0;
  for (let at = endOfLine(source, from); at < to; at = endOfLine(source, at + 1)) count++;
  return count;
}

/** Reports a marker, or a line, that is not where it can be. */
type Misplaced = (line: number, message: string) => void;

/**
 * Checks the markers of a file, their order, and how the file ends (section 2).
 * What is missing is an error on the line of what stands in its place, or on
 * the last line if nothing does.
 */
export function checkSections(source: string, sections: readonly Section[], report: Report): void {
  const lastLine = countLineFeeds(source, 0, source.length) + (source.endsWith("\n") ? 0 : 1);
  const misplaced: Misplaced = (line, message) => report(line, "section-order", message);
  // A marker with an unknown name has its own error, and says nothing of the order.
  const known = sections.filter(({ name }) => ORDER.includes(name));
  checkMarkers(sections, report);
  if (known[0]?.name === "meta") checkFirstMarker(source, sections[0], misplaced);
  checkStart(known, lastLine, misplaced);
  checkOrder(known, misplaced);
  checkEnd(source, sections.at(-1), lastLine, report);
}

/**
 * Checks that each marker is written as section 2 shows it: one of its names,
 * and nothing after the name where the section takes no arguments, not even a
 * space. What the marker of an asset needs is checked with the asset.
 */
function checkMarkers(sections: readonly Section[], report: Report): void {
  for (const section of sections) {
    const { name, line, rest } = section;
    if (!ORDER.includes(name)) {
      report(
        line,
        "unknown-section",
        `There is no section ${quoted(name)}: a line that begins with \`${MARKER}\` starts one of ${ORDER.join(", ")}.`,
      );
    } else if (rest !== "" && !WITH_ARGUMENTS.includes(name)) {
      report(
        line,
        "bad-marker",
        `Nothing follows \`${MARKER}${name}\` on its line, not even a space or a tab.`,
      );
    } else if (name === "signature" && !argumentsOf(section)) {
      report(
        line,
        "bad-marker",
        `The marker \`${MARKER}signature\` has one space before each of its arguments and nothing after the last, not even a space.`,
      );
    }
  }
}

/**
 * Checks that nothing stands between the first line and the first marker, not
 * even an empty line. After a line that is no first line there is no second
 * error: the first line can be one of those that follow. There is none either
 * in a file that does not start with `meta`: they can be the lines of that
 * section, and its marker is what is missing.
 * The specification does not say this yet.
 */
function checkFirstMarker(source: string, first: Section | undefined, misplaced: Misplaced): void {
  if (first && first.line > 2 && isMeantAsFirstLine(source)) {
    misplaced(
      2,
      `This line is in no section: the marker \`${MARKER}meta\` comes right after the first line.`,
    );
  }
}

/**
 * Checks that the file starts with `meta` and `body`. If it does not, the
 * first marker that is another one than the one that is due has the error.
 * What is due there has none, whether it comes late or never. If that marker
 * is a second `meta`, its error is that it is one.
 */
function checkStart(known: readonly Section[], lastLine: number, misplaced: Misplaced): void {
  const place = FIRST.findIndex((name, index) => known[index]?.name !== name);
  const due = FIRST[place];
  if (due === undefined) return;
  const found = known[place];
  if (!found) {
    // With no marker at all, the line after the first stands where `meta` is due.
    misplaced(
      place === 0 ? Math.min(2, lastLine) : lastLine,
      `The file has no section \`${due}\`, which starts with the line \`${MARKER}${due}\`.`,
    );
  } else if (!FIRST.slice(0, place).includes(found.name)) {
    misplaced(
      found.line,
      `The marker \`${MARKER}${due}\` does not stand before this one: a file starts with the sections \`meta\` and \`body\`.`,
    );
  }
}

/** Checks that only assets repeat, and the order of the sections after the body (section 2). */
function checkOrder(known: readonly Section[], misplaced: Misplaced): void {
  const seen = new Set<string>();
  let before = "";
  for (const { name, line } of known) {
    if (seen.has(name) && name !== "asset") {
      misplaced(line, `The file has a second section \`${name}\`, and only assets repeat.`);
    } else if (!FIRST.includes(name) && ORDER.indexOf(name) < ORDER.indexOf(before)) {
      misplaced(
        line,
        `The section \`${name}\` stands before the section \`${before}\`, not after it.`,
      );
    }
    seen.add(name);
    before = name;
  }
}

/**
 * Checks that the file ends with the marker of the section `end` (section 2).
 * A marker with an unknown name on the last line is most likely that one, and
 * it has an error already.
 */
function checkEnd(
  source: string,
  last: Section | undefined,
  lastLine: number,
  report: Report,
): void {
  if (last?.line === lastLine && !ORDER.includes(last.name)) return;
  if (last?.name !== "end") {
    report(lastLine, "missing-end", `The last line of the file is not \`${MARKER}end\`.`);
  } else if (last.text !== "") {
    report(
      last.line + 1,
      "trailing-data",
      `Something follows \`${MARKER}end\`, which is the last line of a file.`,
    );
  } else if (!source.endsWith("\n")) {
    report(last.line, "bad-end", `The line \`${MARKER}end\` does not end with a line feed.`);
  }
}
