import type { Report } from "../problem.ts";
import type {
  Block,
  CodeBlock,
  Directive,
  Heading,
  HtmlBlock,
  List,
  Paragraph,
  Quote,
  Table,
} from "../tree.ts";
import { trimEnd } from "./characters.ts";
import { Definitions } from "./definitions.ts";
import {
  type Holder,
  type Item,
  type OpenDirective,
  type OpenList,
  goesOn,
  holding,
  readQuoteMark,
} from "./holders.ts";
import { type HtmlEnd, holdsHtmlEnd, htmlBlockEnd } from "./html.ts";
import type { Unread } from "./inlines.ts";
import { type Line, codeIndent, isBlankFrom } from "./line.ts";
import { OpenParagraph } from "./paragraph.ts";
import { readDelimiterRow, readRow } from "./rows.ts";
import {
  type Fence,
  type ListMarker,
  closesDirective,
  closesFence,
  headingLevel,
  isRule,
  isTwoColons,
  readBox,
  readCodeLine,
  readDirectiveLine,
  readFence,
  readHeading,
  readHeadingAttributes,
  readListMarker,
  startsWithColons,
  underlineLevel,
} from "./starts.ts";
import { TableReader } from "./table.ts";

/**
 * How deep quotes, list items and directives may nest (section 5). A leaf
 * directive does not count, since it holds nothing.
 * The specification does not say this yet.
 */
const deepestNesting = 32;

/** The block that takes the text of the lines and holds no blocks. */
type Leaf =
  | OpenParagraph
  | { type: "fence"; block: CodeBlock; lines: string[]; fence: Fence; indent: number }
  | { type: "code"; block: CodeBlock; lines: string[] }
  | { type: "html"; block: HtmlBlock; lines: string[]; end: HtmlEnd }
  | { type: "table"; block: Table };

/** Where a line stands, which says what it can start. */
interface Place {
  /** How many of the open holders the line is in. */
  depth: number;
  /** The paragraph that goes on with the line if the line starts no block. */
  paragraph: OpenParagraph | undefined;
  /** Whether the line is in all that holds the paragraph, and so straight under it. */
  isUnderParagraph: boolean;
}

/**
 * What a line starts: a block that may hold more of the line, or a block that
 * takes all of it.
 */
type Started = "holder" | "leaf" | undefined;

/** Reads lines into blocks (section 3.1). */
export class BlockReader {
  readonly blocks: Block[] = [];
  readonly unread: Unread[] = [];
  readonly definitions: Definitions;
  readonly #report: Report;
  readonly #tables: TableReader;
  readonly #body: Holder = { type: "body", ...holding(this.blocks) };
  /** The open blocks that hold blocks, from the outside in. */
  readonly #holders: Holder[] = [this.#body];
  #leaf: Leaf | undefined;
  #isTooDeep = false;

  constructor(report: Report) {
    this.#report = report;
    this.definitions = new Definitions(report);
    this.#tables = new TableReader(this.unread, report);
  }

  readLine(line: Line): void {
    this.#isTooDeep = false;
    const depth = this.#countHolders(line);
    const isInAll = depth === this.#holders.length;
    if (isInAll && this.#leaf?.type === "fence") this.#readCode(line, this.#leaf);
    else if (this.#readClosingLine(line, depth)) return;
    else if (isInAll && this.#leaf?.type === "html") this.#readHtml(line, this.#leaf);
    else if (isInAll && this.#leaf?.type === "code") this.#readIndentedCode(line, this.#leaf);
    else this.#readStarts(line, this.#placeAt(depth));
  }

  /** Ends all blocks after the last line. */
  end(): void {
    this.#closeTo(1);
  }

  /** Reads what the holders start the line with, and gives how many the line is in. */
  #countHolders(line: Line): number {
    let depth = 0;
    for (const holder of this.#holders) {
      if (!goesOn(holder, line)) break;
      depth++;
    }
    return depth;
  }

  #placeAt(depth: number): Place {
    const paragraph = this.#leaf?.type === "paragraph" ? this.#leaf : undefined;
    const isUnderParagraph = paragraph !== undefined && depth === this.#holders.length;
    return { depth, paragraph, isUnderParagraph };
  }

  /**
   * Reads the line if it closes the directive that it is straight in, or if it
   * was to close one there that is text. A block of HTML ends before the first
   * (section 3.1, HTML), and before the second as well.
   */
  #readClosingLine(line: Line, depth: number): boolean {
    const holder = this.#holders[depth - 1];
    if (holder === undefined || line.isIndented || !closesDirective(line.content)) return false;
    if (holder.closingLinesDue > 0) {
      holder.closingLinesDue--;
      this.#readColons(line, this.#placeAt(depth));
      return true;
    }
    if (holder.type !== "directive") return false;
    holder.isClosed = true;
    this.#closeTo(depth - 1);
    return true;
  }

  /** Reads the blocks that start on the line, and then its text. */
  #readStarts(line: Line, first: Place): void {
    if (line.isBlank) this.#closeTo(first.depth);
    let place = first;
    while (!line.isBlank) {
      const started = this.#start(line, place);
      if (started === undefined) this.#readText(line, place);
      if (started !== "holder") return;
      place = this.#placeAt(this.#holders.length);
    }
  }

  #start(line: Line, place: Place): Started {
    if (line.isIndented) {
      // Code does not end a paragraph.
      return place.paragraph === undefined ? this.#startIndentedCode(line, place) : undefined;
    }
    const content = line.content;
    return (
      this.#startQuote(line, place) ??
      this.#startHeading(line, place, content) ??
      this.#startFence(line, place, content) ??
      this.#startHtml(line, place) ??
      this.#makeHeading(place, content) ??
      this.#startRule(line, place, content) ??
      this.#startItem(line, place, content) ??
      this.#startDirective(line, place, content) ??
      this.#makeTable(line, place, content)
    );
  }

  /** Reads a line that starts no block. */
  #readText(line: Line, place: Place): void {
    const leaf = this.#leaf;
    if (leaf?.type === "table" && place.depth === this.#holders.length) {
      if (this.#tables.addRow(leaf.block, line)) return;
    }
    const paragraph = place.paragraph ?? this.#startParagraph(line, place, true);
    paragraph.add(line.content, place.paragraph === undefined || place.isUnderParagraph);
    paragraph.isTooDeep ||= this.#isTooDeep;
  }

  /**
   * Reads a line of colons that is an error as text. It goes on with a paragraph
   * straight above it and starts one anywhere else: it is no row of a table,
   * and it is in no quote and no list item that it lacks the marks of.
   */
  #readColons(line: Line, place: Place): void {
    const above = place.isUnderParagraph ? place.paragraph : undefined;
    const paragraph = above ?? this.#startParagraph(line, place, true);
    paragraph.add(line.content, false);
    paragraph.isTooDeep ||= this.#isTooDeep;
  }

  #startParagraph(line: Line, place: Place, mayDefine: boolean): OpenParagraph {
    this.#holderFor(place);
    const paragraph = new OpenParagraph(line.number, mayDefine);
    this.#leaf = paragraph;
    return paragraph;
  }

  #startQuote(line: Line, place: Place): Started {
    if (!line.startsWith(">") || !this.#hasRoom(line, place)) return undefined;
    const quote: Quote = { type: "quote", line: line.number, children: [] };
    this.#put(quote, place);
    this.#holders.push({ type: "quote", ...holding(quote.children) });
    readQuoteMark(line);
    return "holder";
  }

  #startHeading(line: Line, place: Place, content: string): Started {
    const level = headingLevel(content);
    if (level === undefined) return undefined;
    const { text, attributes } = readHeading(content, level);
    const heading: Heading = {
      type: "heading",
      line: line.number,
      level,
      content: [],
      ...attributes,
    };
    this.#put(heading, place);
    this.unread.push({ text, line: line.number, content: heading.content });
    return "leaf";
  }

  /**
   * Makes a heading of the paragraph over a line of `=` or of `-`. That line
   * has the marks of all that holds the paragraph (section 3.1, Lines that go
   * on), but any line of the paragraph may lack them.
   * The specification does not say this yet.
   */
  #makeHeading(place: Place, content: string): Started {
    const level = place.isUnderParagraph ? underlineLevel(content) : undefined;
    if (level === undefined || place.paragraph === undefined) return undefined;
    place.paragraph.takeDefinitions(this.definitions);
    if (place.paragraph.isEmpty) return undefined;
    const { line, text: lines } = place.paragraph;
    const lastLine = lines.lastIndexOf("\n") + 1;
    const last = readHeadingAttributes(lines.slice(lastLine), lastLine === 0);
    const heading: Heading = { type: "heading", line, level, content: [], ...last.attributes };
    this.#leaf = undefined;
    this.#put(heading, place);
    const text = lines.slice(0, lastLine) + last.text;
    this.unread.push({ text, line, content: heading.content });
    return "leaf";
  }

  #startFence(line: Line, place: Place, content: string): Started {
    const fence = readFence(content);
    if (fence === undefined) return undefined;
    const block: CodeBlock = { type: "code", line: line.number, info: fence.info, text: "" };
    const { indent } = line;
    this.#put(block, place);
    this.#leaf = { type: "fence", block, lines: [], fence, indent };
    return "leaf";
  }

  #startIndentedCode(line: Line, place: Place): Started {
    const block: CodeBlock = { type: "code", line: line.number, info: "", text: "" };
    this.#put(block, place);
    this.#leaf = { type: "code", block, lines: [] };
    this.#readIndentedCode(line, this.#leaf);
    return "leaf";
  }

  #startHtml(line: Line, place: Place): Started {
    const end = htmlBlockEnd(line.text, line.start, place.paragraph !== undefined);
    if (end === undefined) return undefined;
    const block: HtmlBlock = { type: "html", line: line.number, text: "" };
    this.#put(block, place);
    // One block is one error, whatever is in it.
    this.#report(
      line.number,
      "raw-html",
      "A document holds no HTML: write `\\<` for a `<` that is text, and put markup that is to be shown in a code block.",
    );
    this.#leaf = { type: "html", block, lines: [], end };
    this.#readHtml(line, this.#leaf);
    return "leaf";
  }

  #startRule(line: Line, place: Place, content: string): Started {
    if (!isRule(content)) return undefined;
    this.#put({ type: "rule", line: line.number }, place);
    return "leaf";
  }

  #startItem(line: Line, place: Place, content: string): Started {
    const marker = readListMarker(content);
    if (marker === undefined) return undefined;
    const isBare = isBlankFrom(content, marker.width);
    // Not every item ends a paragraph (section 3.1, Paragraphs). Each does if
    // its line lacks the marks of what holds the paragraph, as in CommonMark.
    // The specification does not say this yet.
    if (place.isUnderParagraph && (isBare || (marker.number ?? 1) !== 1)) return undefined;
    if (!this.#hasRoom(line, place)) return undefined;

    const indent = line.indent;
    line.skipMark(marker.width);
    // Content that is five columns or more after the marker is code, and it is
    // indented from one space after the marker on (section 3.1, Indentation).
    const gap = isBare || line.indent > codeIndent ? 1 : line.indent;
    line.skipIndent(gap);
    const width = indent + marker.width + gap;
    const item: Item = { type: "item", ...holding([]), width, isEmpty: isBare };
    const isTicked = line.isIndented ? undefined : readBox(line.content);
    this.#putItem(item, marker, isTicked, line, place);
    if (isTicked === undefined) return "holder";

    line.skipMark("[ ]".length);
    if (line.isBlank) return "leaf";
    const inItem = this.#placeAt(this.#holders.length);
    this.#startParagraph(line, inItem, false).add(line.content, true);
    return "leaf";
  }

  /** Puts an item in the list that it goes on with, or in a new one. */
  #putItem(
    item: Item,
    marker: ListMarker,
    isTicked: boolean | undefined,
    line: Line,
    place: Place,
  ): void {
    this.#closeTo(place.depth);
    const before = this.#innermost().list;
    const isSameList = before !== undefined && before.mark === marker.mark;
    const { list, boxes } = isSameList ? before : this.#startList(marker, line, place);
    list.items.push(item.blocks);
    boxes.push(isTicked ?? null);
    if (isTicked !== undefined) list.ticked = boxes;
    this.#holders.push(item);
  }

  #startList(marker: ListMarker, line: Line, place: Place): OpenList {
    const isOrdered = marker.number !== undefined;
    const list: List = { type: "list", line: line.number, ordered: isOrdered, items: [] };
    if (marker.number !== undefined) list.start = marker.number;
    const open: OpenList = { list, mark: marker.mark, boxes: [] };
    this.#put(list, place).list = open;
    return open;
  }

  #startDirective(line: Line, place: Place, content: string): Started {
    const written = readDirectiveLine(content);
    if (written === undefined) return this.#readBadDirective(line, place, content);
    const { name, attributes, isLeaf } = written;
    if (!isLeaf && !this.#hasRoom(line, place)) return this.#readUnopened(line, place);
    const { number } = line;
    const directive: Directive = {
      type: "directive",
      line: number,
      name,
      ...attributes,
      children: [],
    };
    this.#put(directive, place);
    if (isLeaf) return "leaf";
    const inIt = holding(directive.children);
    this.#holders.push({ type: "directive", ...inIt, name, line: number, isClosed: false });
    return "leaf";
  }

  /**
   * Reads a line of three colons or more that opens no directive and has none
   * to close: a directive around the quote or the list item that the line is
   * in is not closed by it. The line is an error, and it is text. So is a line
   * of two colons and nothing else. Any other line of two colons that is no
   * leaf directive is text without an error (section 3.1, Directives).
   */
  #readBadDirective(line: Line, place: Place, content: string): Started {
    if (isTwoColons(content)) {
      this.#report(
        line.number,
        "bad-directive",
        "Two colons alone close nothing: three or more close a directive, and two come before the name of one with no content, as in `:: page-break`. Write `\\::` for colons that are text.",
      );
      this.#readColons(line, place);
      return "leaf";
    }
    if (!startsWithColons(content)) return undefined;
    if (!closesDirective(content)) {
      this.#report(
        line.number,
        "bad-directive",
        "After three colons or more comes the name of a directive in small letters, digits and hyphens, with a letter first, and then an attribute block or nothing, as in `::: note {.wide}`: write `\\:::` for colons that are text.",
      );
      return this.#readUnopened(line, place);
    }
    this.#report(
      line.number,
      "bad-directive",
      "There is no directive for this line to close: one is closed in the quote or the list item that it is opened in.",
    );
    this.#readColons(line, place);
    return "leaf";
  }

  /** Reads as text a line that was to open a directive, which has a closing line to come. */
  #readUnopened(line: Line, place: Place): Started {
    this.#readColons(line, place);
    this.#innermost().closingLinesDue++;
    return "leaf";
  }

  /**
   * Makes a table of the rows over a delimiter row. A line that can start
   * another block is no delimiter row: `- | -` is a list item.
   * The specification does not say this yet.
   */
  #makeTable(line: Line, place: Place, content: string): Started {
    if (!place.isUnderParagraph || place.paragraph === undefined) return undefined;
    const align = readDelimiterRow(content);
    const rows = align === undefined ? [] : place.paragraph.takeHeaderRows(align.length);
    if (align === undefined || rows[0] === undefined) return undefined;
    const table: Table = { type: "table", line: rows[0].line, align, head: [], rows: [] };
    this.#put(table, place);
    this.#tables.addHead(table, rows);
    this.#tables.checkDelimiterRow(readRow(content), line.number);
    this.#leaf = { type: "table", block: table };
    return "leaf";
  }

  /**
   * Whether one more quote, list item or directive may nest here (section 5).
   * If not, its mark is text, and so is what follows it on the line. That is
   * one error for each paragraph that has such marks.
   */
  #hasRoom(line: Line, place: Place): boolean {
    if (place.depth <= deepestNesting) return true;
    if (!this.#isTooDeep && place.paragraph?.isTooDeep !== true) {
      this.#report(
        line.number,
        "too-deep",
        `Quotes, list items and directives nest at most ${deepestNesting} deep.`,
      );
    }
    this.#isTooDeep = true;
    return false;
  }

  /** Puts a block where the line stands, and gives what holds it. */
  #put(block: Block, place: Place): Holder {
    const holder = this.#holderFor(place);
    holder.blocks.push(block);
    return holder;
  }

  /**
   * What holds the next block. All that is open in it ends, a list too. So it
   * does before a definition, which is no block.
   * The specification does not say this yet.
   */
  #holderFor(place: Place): Holder {
    this.#closeTo(place.depth);
    const holder = this.#innermost();
    holder.list = undefined;
    if (holder.type === "item") holder.isEmpty = false;
    return holder;
  }

  #innermost(): Holder {
    return this.#holders.at(-1) ?? this.#body;
  }

  #readCode(line: Line, leaf: Leaf & { type: "fence" }): void {
    if (!line.isIndented && closesFence(line.content, leaf.fence)) {
      leaf.block.text = leaf.lines.join("\n");
      this.#leaf = undefined;
      return;
    }
    line.skipIndent(leaf.indent);
    leaf.lines.push(readCodeLine(line.rest));
  }

  #readIndentedCode(line: Line, leaf: Leaf & { type: "code" }): void {
    if (line.isIndented || line.isBlank) {
      line.skipIndent(codeIndent);
      leaf.lines.push(line.rest);
      return;
    }
    this.#closeLeaf();
    this.#readStarts(line, this.#placeAt(this.#holders.length));
  }

  #readHtml(line: Line, leaf: Leaf & { type: "html" }): void {
    if (leaf.end === "blank line") {
      if (line.isBlank) this.#closeLeaf();
      else leaf.lines.push(line.rest);
      return;
    }
    leaf.lines.push(line.rest);
    if (holdsHtmlEnd(line.rest, leaf.end)) this.#closeLeaf();
  }

  /** Ends all that is open deeper than this many holders. */
  #closeTo(depth: number): void {
    this.#closeLeaf();
    while (this.#holders.length > depth) {
      const holder = this.#holders.pop();
      if (holder?.type === "directive" && !holder.isClosed) this.#reportUnclosed(holder);
    }
  }

  #closeLeaf(): void {
    const leaf = this.#leaf;
    this.#leaf = undefined;
    if (leaf === undefined || leaf.type === "table") return;
    if (leaf.type === "paragraph") {
      this.#closeParagraph(leaf);
      return;
    }
    if (leaf.type === "fence") {
      // The blank lines at its end are of the block, as in CommonMark.
      leaf.block.text = leaf.lines.join("\n");
      const marks = leaf.fence.mark === "~" ? "tildes" : "backticks";
      this.#report(
        leaf.block.line,
        "unclosed-fence",
        `The code block has no closing line: end it with a line of ${leaf.fence.length} ${marks}.`,
      );
      return;
    }
    leaf.block.text = withoutBlankEnd(leaf.lines).join("\n");
  }

  #closeParagraph(open: OpenParagraph): void {
    open.takeDefinitions(this.definitions);
    if (open.isEmpty) return;
    const paragraph: Paragraph = { type: "paragraph", line: open.line, content: [] };
    this.#innermost().blocks.push(paragraph);
    this.unread.push({ text: trimEnd(open.text), line: open.line, content: paragraph.content });
  }

  /**
   * A directive with no closing line goes on to the end of what holds it, as a
   * code block does. The specification does not say this yet.
   */
  #reportUnclosed({ name, line }: OpenDirective): void {
    this.#report(
      line,
      "unclosed-directive",
      `The directive "${name}" has no closing line: end it with a line of \`:::\`.`,
    );
  }
}

/** The lines without the blank ones at their end, which are of no block. */
function withoutBlankEnd(lines: readonly string[]): readonly string[] {
  let end = lines.length;
  while (end > 0 && isBlankFrom(lines[end - 1] ?? "", 0)) end--;
  return lines.slice(0, end);
}
