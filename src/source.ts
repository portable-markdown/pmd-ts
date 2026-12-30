import type { Cell, Inline } from "./tree.ts";

// What the checks need to know of how the text is written, and the tree does
// not have.

/**
 * How each cell of a table is written between its pipes, without the spaces
 * around it. The rules of a `table` directive are about that text: `\<` and
 * `<` are the same text in the tree. A cell that its row lacks is not in here:
 * in the tree it is an empty one.
 */
export const cellSource = new WeakMap<Cell, string>();

/**
 * The line of the file on which a link, an image or an inline directive
 * starts. In the tree only blocks and rows have a line.
 */
export const lineOf = new WeakMap<Inline, number>();
