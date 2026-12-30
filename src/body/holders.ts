import type { Block, List } from "../tree.ts";
import type { Line } from "./line.ts";

// The blocks that hold other blocks, while lines are read into them.

interface Common {
  blocks: Block[];
  /** The list that a list item on the next line may go on with. */
  list: OpenList | undefined;
  /**
   * How many closing lines are still to come of directives straight in here
   * that are text, because they are written wrongly or nested too deep. Such a
   * closing line is text as well: it is no second error, and it closes no
   * directive around it.
   */
  closingLinesDue: number;
}

/** What a block that holds these blocks starts with. */
export function holding(blocks: Block[]): Common {
  return { blocks, list: undefined, closingLinesDue: 0 };
}

interface Body extends Common {
  type: "body";
}

interface Quote extends Common {
  type: "quote";
}

export interface Item extends Common {
  type: "item";
  /** How many columns indent the content of the item. */
  width: number;
  /**
   * Whether nothing stands in the item yet, not even a box, or a definition,
   * which is no block. The specification does not say this yet.
   */
  isEmpty: boolean;
}

export interface OpenDirective extends Common {
  type: "directive";
  name: string;
  /** The line of the file that opens it. */
  line: number;
  isClosed: boolean;
}

export type Holder = Body | Quote | Item | OpenDirective;

/** A list that may get more items. */
export interface OpenList {
  list: List;
  mark: string;
  /** For each item, whether its box is ticked, or `null` if it has none. */
  boxes: (boolean | null)[];
}

/**
 * Whether the block goes on with this line, by what the line starts with. If
 * it does, that is read.
 */
export function goesOn(holder: Holder, line: Line): boolean {
  switch (holder.type) {
    case "body":
    case "directive":
      return true;
    case "quote":
      if (line.isIndented || !line.startsWith(">")) return false;
      readQuoteMark(line);
      return true;
    case "item":
      // An item that starts with a blank line ends at a second one.
      if (line.isBlank ? holder.isEmpty : line.indent < holder.width) return false;
      line.skipIndent(holder.width);
      return true;
  }
}

/** Reads over a `>` and the one space after it that is of the mark. */
export function readQuoteMark(line: Line): void {
  line.skipMark(1);
  line.skipIndent(1);
}
