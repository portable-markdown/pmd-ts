import { runLength } from "./characters.ts";

/** The runs of backticks of a text, so that the one that ends a code span is found at once. */
export class BacktickRuns {
  /** The places of the runs of each length, the last one first. */
  readonly #byLength = new Map<number, number[]>();

  constructor(text: string) {
    let at = text.indexOf("`");
    while (at !== -1) {
      const length = runLength(text, at);
      const places = this.#byLength.get(length);
      if (places === undefined) this.#byLength.set(length, [at]);
      else places.push(at);
      at = text.indexOf("`", at + length);
    }
    for (const places of this.#byLength.values()) places.reverse();
  }

  /**
   * The first run of this length at `from` or after it. No call may ask for an
   * earlier place than the one before.
   */
  find(length: number, from: number): number | undefined {
    const places = this.#byLength.get(length);
    if (places === undefined) return undefined;
    while ((places.at(-1) ?? from) < from) places.pop();
    return places.at(-1);
  }
}

/**
 * The text of a code span: a line end is a space, and one space goes from
 * both ends if both have one and there is more than spaces, as in CommonMark.
 */
export function readCodeSpan(source: string): string {
  const text = source.replaceAll("\n", " ");
  const isPadded = text.startsWith(" ") && text.endsWith(" ");
  if (!isPadded || isOnlySpaces(text)) return text;
  return text.slice(1, -1);
}

function isOnlySpaces(text: string): boolean {
  for (let at = 0; at < text.length; at++) {
    if (text[at] !== " ") return false;
  }
  return true;
}
