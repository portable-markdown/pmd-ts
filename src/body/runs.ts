import { characterBefore, isPunctuation, isWhitespace } from "./characters.ts";

/**
 * A run of asterisks, underscores or tildes. What opens and closes at it is
 * known once it is paired with others.
 */
export interface Run {
  type: "run";
  mark: string;
  /** How many marks it is written with. */
  length: number;
  /** How many of them are in no pair, and so are text. */
  left: number;
  canOpen: boolean;
  canClose: boolean;
  /** How many elements end at it. */
  closed: number;
  /**
   * The elements that start at it, from the innermost out, each by the number
   * of its marks.
   */
  opened: number[];
  /** Where it stands among all runs of the text. */
  order: number;
  /** Its neighbours among the runs that may still find a partner. */
  before: Run | undefined;
  after: Run | undefined;
}

/**
 * Whether a run opens or closes something, by the characters on both sides of
 * it (section 3.3, Emphasis). They are the ones that are written: beside
 * `&nbsp;` stands a `;` or an `&`, and no space.
 * The specification does not say this yet.
 */
function readSides(text: string, start: number, end: number): Pick<Run, "canOpen" | "canClose"> {
  const before = characterBefore(text, start);
  const after = text.codePointAt(end);
  const isSpaceBefore = before === undefined || isWhitespace(before);
  const isSpaceAfter = after === undefined || isWhitespace(after);
  const isMarkBefore = before !== undefined && isPunctuation(before);
  const isMarkAfter = after !== undefined && isPunctuation(after);
  const canOpen = !isSpaceAfter && (!isMarkAfter || isSpaceBefore || isMarkBefore);
  const canClose = !isSpaceBefore && (!isMarkBefore || isSpaceAfter || isMarkAfter);
  // Inside a word, underscores are text.
  if (text[start] === "_" && canOpen && canClose) {
    return { canOpen: isMarkBefore, canClose: isMarkAfter };
  }
  return { canOpen, canClose };
}

/**
 * The runs of a text that may still pair, and CommonMark's algorithm that
 * pairs them (section 3.3, Emphasis and Struck text).
 */
export class Runs {
  #last: Run | undefined;
  #count = 0;

  /** The last run that may still pair. */
  get last(): Run | undefined {
    return this.#last;
  }

  /** Adds the run that stands at `start` and has this length. */
  add(text: string, start: number, length: number): Run {
    const run: Run = {
      type: "run",
      mark: text[start] ?? "",
      length,
      left: length,
      ...readSides(text, start, start + length),
      closed: 0,
      opened: [],
      order: ++this.#count,
      before: this.#last,
      after: undefined,
    };
    if (!run.canOpen && !run.canClose) return run;
    if (this.#last !== undefined) this.#last.after = run;
    this.#last = run;
    return run;
  }

  /**
   * Pairs the runs after `bottom`, or all of them. After that none of them
   * can find a partner any more.
   */
  pairAfter(bottom: Run | undefined): void {
    if (this.#last === bottom) return;
    // For each kind of closing run, the place from where on an opening run
    // may still be found. What is before it has been looked at.
    const searched = new Map<string, number>();
    let closer = this.#firstAfter(bottom);
    while (closer !== undefined) {
      if (!closer.canClose) {
        closer = closer.after;
        continue;
      }
      const kind = kindOf(closer);
      const opener = findOpener(closer, Math.max(bottom?.order ?? 0, searched.get(kind) ?? 0));
      if (opener === undefined) {
        searched.set(kind, closer.before?.order ?? 0);
        closer = closer.after;
        continue;
      }
      pair(opener, closer);
      opener.after = closer;
      closer.before = opener;
      if (opener.left === 0) this.#remove(opener);
      if (closer.left > 0) continue;
      const next: Run | undefined = closer.after;
      this.#remove(closer);
      closer = next;
    }
    this.#last = bottom;
    if (bottom !== undefined) bottom.after = undefined;
  }

  #firstAfter(bottom: Run | undefined): Run | undefined {
    let first = this.#last;
    while (first !== undefined && first.before !== bottom) first = first.before;
    return first;
  }

  #remove(run: Run): void {
    if (run.before !== undefined) run.before.after = run.after;
    if (run.after !== undefined) run.after.before = run.before;
    else this.#last = run.before;
  }
}

/** Closing runs of one kind find the same opening runs. */
function kindOf(run: Run): string {
  if (run.mark === "~") return `~${run.length}`;
  return `${run.mark}${run.length % 3}${run.canOpen ? "both" : ""}`;
}

/** The nearest run before `closer`, and after the one of this order, that it closes. */
function findOpener(closer: Run, after: number): Run | undefined {
  let opener = closer.before;
  while (opener !== undefined && opener.order > after) {
    if (opener.canOpen && canPair(opener, closer)) return opener;
    opener = opener.before;
  }
  return undefined;
}

function canPair(opener: Run, closer: Run): boolean {
  if (opener.mark !== closer.mark) return false;
  if (closer.mark === "~") return opener.length === closer.length;
  // The rule of three.
  const isUnclear = opener.canClose || closer.canOpen;
  const isThird = (opener.length + closer.length) % 3 === 0 && closer.length % 3 !== 0;
  return !(isUnclear && isThird);
}

function pair(opener: Run, closer: Run): void {
  const isStrong = opener.left >= 2 && closer.left >= 2;
  const marks = opener.mark === "~" ? opener.length : isStrong ? 2 : 1;
  opener.left -= marks;
  closer.left -= marks;
  opener.opened.push(marks);
  closer.closed++;
}
