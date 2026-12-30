import { type Definitions, countLineEnds, readDefinitions } from "./definitions.ts";
import { type WrittenRow, readRow } from "./rows.ts";

interface ParagraphLine {
  /** The line without the spaces and tabs that indent it. */
  text: string;
  /**
   * Whether the line may be a header row of a table. One that goes on with the
   * paragraph without the marks of what holds it is none (section 3.1, Lines
   * that go on), and neither is one of three colons or more. Straight above a
   * delimiter row, it leaves that row without a table.
   * The specification does not say this yet.
   */
  mayBeRow: boolean;
}

/** A row above a delimiter row, and the line of the file that it is on. */
export interface HeaderRow {
  row: WrittenRow;
  line: number;
}

/** A paragraph that the next line may go on with. */
export class OpenParagraph {
  readonly type = "paragraph";
  /** The line of the file that its first line is. */
  line: number;
  /** Whether a mark in it would start a block that is nested too deep. */
  isTooDeep = false;
  readonly #lines: ParagraphLine[] = [];
  readonly #mayDefine: boolean;

  /** A paragraph after the box of a list item starts with no definition. */
  constructor(line: number, mayDefine: boolean) {
    this.line = line;
    this.#mayDefine = mayDefine;
  }

  get isEmpty(): boolean {
    return this.#lines.length === 0;
  }

  get text(): string {
    return this.#lines.map((line) => line.text).join("\n");
  }

  add(text: string, mayBeRow: boolean): void {
    this.#lines.push({ text, mayBeRow });
  }

  /** Takes the definitions away that the paragraph starts with. */
  takeDefinitions(into: Definitions): void {
    if (!this.#mayDefine || !this.#lines[0]?.text.startsWith("[")) return;
    const text = this.text;
    const end = readDefinitions(text, this.line, into);
    const isAll = end === text.length;
    const taken = isAll ? this.#lines.length : countLineEnds(text, 0, end);
    this.#lines.splice(0, taken);
    this.line += taken;
  }

  /**
   * Takes the header rows away that the paragraph ends with, for a delimiter
   * row of this many cells under it (section 3.1, Tables). There are none if
   * the last line has another number of cells or no pipe.
   */
  takeHeaderRows(columns: number): HeaderRow[] {
    const rows: HeaderRow[] = [];
    for (let index = this.#lines.length - 1; index >= 0; index--) {
      const written = this.#lines[index];
      if (written === undefined || !written.mayBeRow) break;
      const row = readRow(written.text);
      const isInPipes = row.startsWithPipe && row.endsWithPipe;
      const isHeader = rows.length === 0 ? row.hasPipe : isInPipes;
      if (!isHeader || row.cells.length !== columns) break;
      rows.push({ row, line: this.line + index });
    }
    this.#lines.length -= rows.length;
    return rows.reverse();
  }
}
