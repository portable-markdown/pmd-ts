import type { Report } from "../problem.ts";
import { skipSpaces, skipSpacesAndLineEnds } from "./characters.ts";
import {
  type Destination,
  readBracketedName,
  readTarget,
  readTitle,
  sharedForm,
  withTitle,
} from "./targets.ts";

/** A name for a target, for the links and the images by reference. */
export interface Definition extends Destination {
  /** The name as it is written. */
  name: string;
  /** The line of the file, from 1. */
  line: number;
  isUsed: boolean;
}

/** The definitions of a text. They hold for all of it, before and after them. */
export class Definitions {
  readonly #byName = new Map<string, Definition>();
  readonly #report: Report;

  constructor(report: Report) {
    this.#report = report;
  }

  /** Of two definitions of one name, the first counts. */
  add(definition: Definition): void {
    const name = sharedForm(definition.name);
    const first = this.#byName.get(name);
    if (first === undefined) {
      this.#byName.set(name, definition);
      return;
    }
    this.#report(
      definition.line,
      "duplicate-definition",
      `The name [${definition.name}] is defined on line ${first.line} already, and that definition is the one that counts.`,
    );
  }

  find(name: string): Definition | undefined {
    return this.#byName.size === 0 ? undefined : this.#byName.get(sharedForm(name));
  }

  /** Reports the definitions that nothing names, once all links are read (section 4). */
  reportUnused(): void {
    for (const { name, line, isUsed } of this.#byName.values()) {
      if (isUsed) continue;
      this.#report(
        line,
        "unused-definition",
        `No link and no image names the definition [${name}].`,
      );
    }
  }
}

/**
 * Reads the definitions that a paragraph starts with, whose first line is
 * `line` of the file (section 3.1, Definitions). Gives where its text starts.
 */
export function readDefinitions(paragraph: string, line: number, into: Definitions): number {
  let at = 0;
  let atLine = line;
  for (;;) {
    const found = readDefinition(paragraph, at);
    if (found === undefined) return at;
    into.add({ ...found.definition, line: atLine, isUsed: false });
    atLine += countLineEnds(paragraph, at, found.end);
    at = found.end;
  }
}

/**
 * A name such as `^1` is one like any other, so that a footnote of one word is
 * a definition, as in CommonMark. The specification does not say this yet.
 */
function readDefinition(
  text: string,
  at: number,
): { definition: Destination & { name: string }; end: number } | undefined {
  const name = readBracketedName(text, at);
  if (name === undefined || text[name.end] !== ":") return undefined;
  const targetStart = skipSpacesAndLineEnds(text, name.end + 1);
  const target = readTarget(text, targetStart);
  if (target === undefined || target.end === targetStart) return undefined;
  const title = readTitleOfDefinition(text, target.end);
  const end = title === undefined ? endOfLine(text, target.end) : title.end;
  if (end === undefined) return undefined;
  const definition = { name: name.text, ...withTitle(target.text, title?.text ?? "") };
  return { definition, end };
}

/** Reads the title after the target that ends at `at`, if nothing follows it on its line. */
function readTitleOfDefinition(
  text: string,
  at: number,
): { text: string; end: number } | undefined {
  const start = skipSpacesAndLineEnds(text, at);
  const title = start === at ? undefined : readTitle(text, start);
  const end = title === undefined ? undefined : endOfLine(text, title.end);
  return title === undefined || end === undefined ? undefined : { text: title.text, end };
}

/** Where the next line starts, if nothing but spaces and tabs is left on this one. */
function endOfLine(text: string, at: number): number | undefined {
  const end = skipSpaces(text, at);
  if (end === text.length) return end;
  return text[end] === "\n" ? end + 1 : undefined;
}

/** How many line ends are from `from` to `to`. It looks no further than that. */
export function countLineEnds(text: string, from: number, to: number): number {
  let count = 0;
  for (let at = from; at < to; at++) if (text[at] === "\n") count++;
  return count;
}
