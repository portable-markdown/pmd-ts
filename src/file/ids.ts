import type { Report } from "../problem.ts";
import type { Attributes } from "../tree.ts";
import type { Placed } from "../parts.ts";
import { quoted } from "../quoted.ts";

/**
 * Reports each id that an element has after another one has it (section 4).
 * The ids of the comments count with those of the body, so the elements are
 * those of both. The ids of what is in a comment count in the same way.
 * The specification does not say this yet.
 */
export function checkIds(elements: readonly Placed<Attributes>[], report: Report): void {
  const lines = new Map<string, number>();
  for (const { part, line } of elements) {
    if (part.id === undefined) continue;
    const first = lines.get(part.id);
    if (first === undefined) {
      lines.set(part.id, line);
    } else {
      report(line, "duplicate-id", `The id ${quoted(part.id)} is on line ${first} already.`);
    }
  }
}

/** The ids that a link or a page reference can name, if the elements are those of the body. */
export function idsOf(elements: readonly Placed<Attributes>[]): Set<string> {
  return new Set(elements.flatMap(({ part }) => (part.id === undefined ? [] : [part.id])));
}
