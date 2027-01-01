// The parts of a document, as plain data: `JSON.stringify` gives all of it.

/** What a PMD file says. */
export interface Document {
  /** The version in the first line, such as `0.1`. */
  pmd: string;
  /** The entries of the meta section, in their order. A key may repeat. */
  meta: [key: string, value: string][];
  body: Block[];
  assets: Asset[];
  /** The entries of the form section, if the file has one. */
  form?: [name: string, value: string][];
  /** The blocks of the comments section, if the file has one. */
  comments?: Block[];
  hasStyle: boolean;
  hasLayout: boolean;
  hasSignature: boolean;
}

/** An embedded file. Its bytes are not part of the tree. */
export interface Asset {
  id: string;
  mediaType: string;
  encoding: "utf8" | "base64";
  /** The line of its marker. */
  line: number;
}

/** What an attribute block gives. Each is left out if there is none. */
export interface Attributes {
  id?: string;
  classes?: string[];
  /** The other keys. `id` and `class` are among them only if their value is an error. */
  attrs?: Record<string, string>;
}

export type Block =
  Heading | Paragraph | CodeBlock | Quote | List | Table | Rule | Directive | HtmlBlock;

/** Every block has the line of the file on which it starts, from 1. */
interface Placed {
  line: number;
}

export interface Heading extends Placed, Attributes {
  type: "heading";
  /** From 1 to 6. */
  level: number;
  content: Inline[];
}

export interface Paragraph extends Placed {
  type: "paragraph";
  content: Inline[];
}

export interface CodeBlock extends Placed {
  type: "code";
  /** The info string. Empty if there is none. */
  info: string;
  text: string;
}

export interface Quote extends Placed {
  type: "quote";
  children: Block[];
}

export interface List extends Placed {
  type: "list";
  ordered: boolean;
  /** The first number, if the list is ordered. */
  start?: number;
  /** The blocks of each item. */
  items: Block[][];
  /**
   * If an item has a box: for every item, whether its box is ticked, and
   * `null` for an item with no box.
   */
  ticked?: (boolean | null)[];
}

export interface Table extends Placed {
  type: "table";
  align: ("left" | "right" | "center" | "none")[];
  /** The header rows: at least one. */
  head: Row[];
  rows: Row[];
}

export interface Row extends Placed, Attributes {
  /** One cell for each column. */
  cells: Cell[];
}

/** What a cell holds, or the cell of a `table` directive that this place joins. */
export type Cell = Inline[] | { join: "before" | "above" };

export interface Rule extends Placed {
  type: "rule";
}

export interface Directive extends Placed, Attributes {
  type: "directive";
  name: string;
  /** Empty for a leaf directive. */
  children: Block[];
}

/** HTML as it is written. No valid document has any. */
export interface HtmlBlock extends Placed {
  type: "html";
  text: string;
}

export type Inline =
  | { type: "text"; text: string }
  | { type: "emph"; content: Inline[] }
  | { type: "strong"; content: Inline[] }
  | { type: "strike"; content: Inline[] }
  | { type: "code"; text: string }
  | { type: "link"; target: string; title?: string; content: Inline[] }
  | { type: "image"; target: string; title?: string; alt: string }
  | InlineDirective
  | { type: "softbreak" }
  | { type: "hardbreak" }
  | { type: "html"; text: string };

export interface InlineDirective extends Attributes {
  type: "directive";
  name: string;
  content: Inline[];
}
