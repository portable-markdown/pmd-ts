import { isSpaceOrTab, skipSpaces } from "./characters.ts";

/** How far a line is indented that is code, or that goes on with a paragraph. */
export const codeIndent = 4;

/** A tab reaches to the next column that is a multiple of this (section 3.1, Tabs). */
const tabWidth = 4;

/**
 * A line of the text, and how much of it the blocks have read that hold what
 * is on it. A tab can be read in part: a quote or a list item takes some of
 * the columns that it reaches over, and the others indent what is in them.
 */
export class Line {
  readonly text: string;
  /** The line of the file, from 1. */
  readonly number: number;
  /** Where the first character is that is no space and no tab. */
  start = 0;
  #startColumn = 0;
  #at = 0;
  #column = 0;
  /** Whether a part of the tab at `#at` is read. */
  #isInTab = false;

  constructor(text: string, number: number) {
    this.text = text;
    this.number = number;
    this.#findStart();
  }

  /** Whether nothing but spaces and tabs is left. */
  get isBlank(): boolean {
    return this.start === this.text.length;
  }

  /** How many columns of spaces and tabs are left before the first character. */
  get indent(): number {
    return this.#startColumn - this.#column;
  }

  /** Whether what is left is indented as code. */
  get isIndented(): boolean {
    return this.indent >= codeIndent;
  }

  /** What is left from the first character on that is no space and no tab. */
  get content(): string {
    return this.text.slice(this.start);
  }

  /** Whether what is left starts with this character, after the indentation. */
  startsWith(character: string): boolean {
    return this.text[this.start] === character;
  }

  /** All that is left. A tab that is read in part is the spaces that are left of it. */
  get rest(): string {
    if (!this.#isInTab) return this.text.slice(this.#at);
    const left = tabWidth - (this.#column % tabWidth);
    return " ".repeat(left) + this.text.slice(this.#at + 1);
  }

  /** Reads over as many columns of the indentation, or all of it if it has fewer. */
  skipIndent(columns: number): void {
    const wanted = Math.min(this.#column + columns, this.#startColumn);
    while (this.#column < wanted) {
      const next = columnAfter(this.text, this.#at, this.#column);
      this.#isInTab = next > wanted;
      this.#column = Math.min(next, wanted);
      if (!this.#isInTab) this.#at++;
    }
  }

  /** Reads over the indentation and a mark of this many characters after it. */
  skipMark(width: number): void {
    this.#at = this.start + width;
    this.#column = this.#startColumn + width;
    this.#isInTab = false;
    this.#findStart();
  }

  #findStart(): void {
    let at = this.#at;
    let column = this.#column;
    while (isSpaceOrTab(this.text.charCodeAt(at))) {
      column = columnAfter(this.text, at, column);
      at++;
    }
    this.start = at;
    this.#startColumn = column;
  }
}

/** The column after the space or the tab at `at`, which starts in `column`. */
function columnAfter(text: string, at: number, column: number): number {
  return text[at] === "\t" ? column + tabWidth - (column % tabWidth) : column + 1;
}

/** Whether nothing but spaces and tabs is in the text from `at` on. */
export function isBlankFrom(text: string, at: number): boolean {
  return skipSpaces(text, at) === text.length;
}
