import {
  isAsciiDigit,
  isAsciiLetter,
  isSpaceTabOrLineEnd,
  skipSpaces,
  skipSpacesAndLineEnds,
} from "./characters.ts";

// HTML as CommonMark finds it. A document that holds any is not valid, but
// what is around it has to be read as CommonMark reads it (sections 3.1 and
// 3.3 of the specification).

/** The tags that end a paragraph, by CommonMark's sixth condition. */
const blockTags = new Set(
  `address article aside base basefont blockquote body caption center col
  colgroup dd details dialog dir div dl dt fieldset figcaption figure footer
  form frame frameset h1 h2 h3 h4 h5 h6 head header hr html iframe legend li
  link main menu menuitem nav noframes ol optgroup option p param search
  section summary table tbody td tfoot th thead title tr track ul`.split(/\s+/),
);

/** The tags whose content may have blank lines, by CommonMark's first condition. */
const literalTags = new Set(["pre", "script", "style", "textarea"]);

/** What ends a block of HTML. */
export type HtmlEnd =
  /** The line that holds one of these texts, in any case of their letters. */
  | { lineWith: readonly string[] }
  /** The line before a blank one. */
  | "blank line";

const literalEnds = [...literalTags].map((tag) => `</${tag}>`);

/**
 * What ends the block of HTML that a line starts, or nothing if the line
 * starts none. A block that may not end a paragraph needs `isAfterParagraph`
 * to be false.
 */
export function htmlBlockEnd(
  line: string,
  at: number,
  isAfterParagraph: boolean,
): HtmlEnd | undefined {
  if (line[at] !== "<") return undefined;
  if (line.startsWith("<!--", at)) return { lineWith: ["-->"] };
  if (line.startsWith("<?", at)) return { lineWith: ["?>"] };
  if (line.startsWith("<![CDATA[", at)) return { lineWith: ["]]>"] };
  if (line[at + 1] === "!") {
    return isAsciiLetter(line.charCodeAt(at + 2)) ? { lineWith: [">"] } : undefined;
  }
  const isClosing = line[at + 1] === "/";
  const nameStart = isClosing ? at + 2 : at + 1;
  const nameEnd = endOfTagName(line, nameStart);
  const name = line.slice(nameStart, nameEnd).toLowerCase();
  if (literalTags.has(name) && !isClosing) {
    return endsTagName(line, nameEnd) ? { lineWith: literalEnds } : undefined;
  }
  if (blockTags.has(name) && (endsTagName(line, nameEnd) || line.startsWith("/>", nameEnd))) {
    return "blank line";
  }
  const tagEnd = isAfterParagraph ? undefined : endOfTag(line, at);
  const isAlone = tagEnd !== undefined && skipSpaces(line, tagEnd) === line.length;
  return isAlone ? "blank line" : undefined;
}

/** Whether the name of a tag may end at `at`: at a space, a tab, `>` or the line's end. */
function endsTagName(line: string, at: number): boolean {
  return at === line.length || line[at] === ">" || line[at] === " " || line[at] === "\t";
}

/** Whether the line holds what ends the block that it is in. */
export function holdsHtmlEnd(line: string, end: { lineWith: readonly string[] }): boolean {
  const small = line.toLowerCase();
  return end.lineWith.some((text) => small.includes(text));
}

/** Where the name of a tag ends that starts at `at`, or `at` if none does. */
function endOfTagName(text: string, at: number): number {
  if (!isAsciiLetter(text.charCodeAt(at))) return at;
  let end = at + 1;
  while (isTagNameCharacter(text.charCodeAt(end))) end++;
  return end;
}

function isTagNameCharacter(code: number): boolean {
  return isAsciiLetter(code) || isAsciiDigit(code) || code === 0x2d;
}

/** Where the open or closing tag ends that starts at `at`, if one does. */
function endOfTag(text: string, at: number): number | undefined {
  if (text[at + 1] === "/") {
    const nameEnd = endOfTagName(text, at + 2);
    const end = skipSpacesAndLineEnds(text, nameEnd);
    return nameEnd > at + 2 && text[end] === ">" ? end + 1 : undefined;
  }
  let next = endOfTagName(text, at + 1);
  if (next === at + 1) return undefined;
  for (;;) {
    const start = skipSpacesAndLineEnds(text, next);
    if (text[start] === ">") return start + 1;
    if (text[start] === "/") return text[start + 1] === ">" ? start + 2 : undefined;
    const end = start === next ? undefined : endOfAttribute(text, start);
    if (end === undefined) return undefined;
    next = end;
  }
}

/** Where the attribute of a tag ends that starts at `at`, with its value. */
function endOfAttribute(text: string, at: number): number | undefined {
  if (!startsAttributeName(text.charCodeAt(at))) return undefined;
  let nameEnd = at + 1;
  while (isAttributeNameCharacter(text.charCodeAt(nameEnd))) nameEnd++;
  const equals = skipSpacesAndLineEnds(text, nameEnd);
  if (text[equals] !== "=") return nameEnd;
  const value = skipSpacesAndLineEnds(text, equals + 1);
  const quote = text[value];
  if (quote === '"' || quote === "'") {
    const last = text.indexOf(quote, value + 1);
    return last === -1 ? undefined : last + 1;
  }
  let end = value;
  while (end < text.length && !endsPlainValue(text.charCodeAt(end))) end++;
  return end === value ? undefined : end;
}

function startsAttributeName(code: number): boolean {
  return isAsciiLetter(code) || code === 0x5f || code === 0x3a;
}

function isAttributeNameCharacter(code: number): boolean {
  return startsAttributeName(code) || isAsciiDigit(code) || code === 0x2e || code === 0x2d;
}

/** Whether the character can not stand in a value of a tag without quotes. */
function endsPlainValue(code: number): boolean {
  return isSpaceTabOrLineEnd(code) || plainValueEnds.has(code);
}

const plainValueEnds = new Set(Array.from("\"'=<>`", (character) => character.charCodeAt(0)));

/**
 * Finds texts in one text, each time from a later place. It remembers where
 * it found each, so that looking for the end of a comment again and again
 * reads the text once.
 */
export class Finder {
  readonly #text: string;
  readonly #found = new Map<string, number>();

  constructor(text: string) {
    this.#text = text;
  }

  /** Where `wanted` ends, if it stands at `from` or after it. */
  endOf(wanted: string, from: number): number | undefined {
    let at = this.#found.get(wanted) ?? 0;
    if (at < from || !this.#found.has(wanted)) {
      const found = this.#text.indexOf(wanted, from);
      at = found === -1 ? Number.POSITIVE_INFINITY : found;
      this.#found.set(wanted, at);
    }
    return at === Number.POSITIVE_INFINITY ? undefined : at + wanted.length;
  }
}

/**
 * Where the HTML ends that starts with the `<` at `at` of a text: a tag, a
 * comment, a processing instruction, a declaration or a CDATA section.
 */
export function endOfHtml(text: string, at: number, finder: Finder): number | undefined {
  if (text[at + 1] === "?") return finder.endOf("?>", at + 2);
  if (text[at + 1] !== "!") return endOfTag(text, at);
  if (text.startsWith("<!-->", at)) return at + 5;
  if (text.startsWith("<!--->", at)) return at + 6;
  if (text.startsWith("<!--", at)) return finder.endOf("-->", at + 4);
  if (text.startsWith("<![CDATA[", at)) return finder.endOf("]]>", at + 9);
  return isAsciiLetter(text.charCodeAt(at + 2)) ? finder.endOf(">", at + 3) : undefined;
}
