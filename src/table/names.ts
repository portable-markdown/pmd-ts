import { quoted } from "../quoted.ts";
import { isName } from "../formula.ts";

/** The names of the columns of a table, or those of its rows. */
export interface Names {
  /** The place of the column or the row with a name, counted from 0. */
  readonly places: ReadonlyMap<string, number>;
  /**
   * Whether an error may keep a name from being here: another one is written
   * wrongly or is there twice, or a `column` line is missing. That is the one
   * fault then, and a name that a formula looks for in vain is no second one.
   */
  readonly mayBeMore: boolean;
}

/** A column or a row, which may have a name. */
interface Named {
  line: number;
  name: string | undefined;
}

/**
 * Reads the names of the columns or of the rows of a table, which are given in
 * their order, and hands what is wrong with one to `wrong`. A name that is
 * there twice is that of the first who has it.
 */
export function readNames(
  named: readonly Named[],
  kind: "column" | "row",
  wrong: (line: number, message: string) => void,
  ofColumns?: Names,
): Names {
  const places = new Map<string, number>();
  let mayBeMore = false;
  for (const [place, { line, name }] of named.entries()) {
    if (name === undefined) continue;
    const problem = problemOf(name, kind, places, ofColumns);
    if (problem === undefined) {
      places.set(name, place);
    } else {
      wrong(line, problem);
      mayBeMore = true;
    }
  }
  return { places, mayBeMore };
}

/** What is wrong with a name after those before it, if anything is (section 3.5). */
function problemOf(
  name: string,
  kind: "column" | "row",
  before: ReadonlyMap<string, number>,
  ofColumns: Names | undefined,
): string | undefined {
  if (!isName(name)) {
    return `${quoted(name)} is no name for a ${kind}: it starts with a small letter and goes on with small letters, digits and \`_\`.`;
  }
  if (ofColumns?.places.has(name)) {
    return `A column has the name ${quoted(name)}, so that no row can have it.`;
  }
  if (before.has(name)) {
    return `Another ${kind} of the table has the name ${quoted(name)} already.`;
  }
  return undefined;
}
