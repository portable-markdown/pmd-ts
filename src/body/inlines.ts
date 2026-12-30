import type { Report } from "../problem.ts";
import { lineOf } from "../source.ts";
import type { Attributes, Inline } from "../tree.ts";
import { readAddress } from "./addresses.ts";
import { type AttributeBlock, readAttributes } from "./attributes.ts";
import { characterBefore, isLetterOrDigit, isSpaceOrTab, runLength } from "./characters.ts";
import { BacktickRuns, readCodeSpan } from "./codespans.ts";
import { ContentBuilder } from "./content.ts";
import { type Definition, type Definitions, countLineEnds } from "./definitions.ts";
import { isEscape, readEntity } from "./escapes.ts";
import { Finder, endOfHtml } from "./html.ts";
import { type Run, Runs } from "./runs.ts";
import { endOfDirectiveName } from "./starts.ts";
import { type Destination, canBeName, readBracketedName, readDestination } from "./targets.ts";

/** Text whose inlines are read once all definitions are known. */
export interface Unread {
  text: string;
  /** The line of the file that the text starts on. */
  line: number;
  /** Where in the tree its inlines go. */
  content: Inline[];
}

/** What the text of a link or an image is given by the brackets around it. */
interface Link {
  type: "link" | "image";
  destination: Destination;
  definition?: Definition;
}

/** What the content of an inline directive is given by what is around it. */
interface Named {
  type: "directive";
  name: string;
  attributes: Attributes;
}

/**
 * The mark that starts a link, an image or an inline directive, such as `[`,
 * `![` or `:name[`. It is text unless it is known what it holds.
 */
interface Opening {
  type: "opening";
  /** The line of the file that its first character is on. */
  line: number;
  written: string;
  holds?: Link | Named;
  /** How the mark that ends it is written, with the target or what else follows. */
  closing: string;
}

/** An opening bracket whose closing bracket is still looked for. */
interface Bracket {
  opening: Opening;
  /** Where the text in the brackets starts. */
  start: number;
  /** The last run before the bracket that may still pair. */
  runBefore: Run | undefined;
  /** Whether another bracket opens in it, so that its text is no name. */
  holdsBracket: boolean;
}

/** A part of the text, in the order in which the parts stand. */
type Part = { type: "text"; text: string } | Inline | Run | Opening | { type: "close" };

/** The characters that text ends at because they may mean something. */
const special = new Uint8Array(128);
for (const character of "\n\\`&<*_~[]!:") special[character.charCodeAt(0)] = 1;

/** Reads the inlines of a text into its place in the tree (section 3.3). */
export function readInlines(unread: Unread, definitions: Definitions, report: Report): void {
  new InlineReader(unread, definitions, report).read();
}

class InlineReader {
  readonly #text: string;
  readonly #definitions: Definitions;
  readonly #report: Report;
  readonly #content: Inline[];
  readonly #parts: Part[] = [];
  readonly #runs = new Runs();
  readonly #brackets: Bracket[] = [];
  readonly #finder: Finder;
  #backticks: BacktickRuns | undefined;
  /**
   * How many of the open brackets have a link in them, which may be an address.
   * They can make no link around it, since a link holds no link (section 3.3,
   * Links).
   */
  #bracketsAroundLink = 0;
  #at = 0;
  /** Where the text starts that is in no part yet. */
  #textStart = 0;
  #line: number;
  #lineAt = 0;

  constructor(unread: Unread, definitions: Definitions, report: Report) {
    this.#text = unread.text;
    this.#line = unread.line;
    this.#content = unread.content;
    this.#definitions = definitions;
    this.#report = report;
    this.#finder = new Finder(unread.text);
  }

  read(): void {
    while (this.#at < this.#text.length) {
      if (special[this.#text.charCodeAt(this.#at)] === 1) this.#readSpecial();
      else this.#at++;
    }
    this.#endText(this.#text.length);
    this.#runs.pairAfter(undefined);
    this.#build();
  }

  #readSpecial(): void {
    switch (this.#text[this.#at]) {
      case "\n":
        return this.#readLineEnd();
      case "\\":
        return this.#readBackslash();
      case "`":
        return this.#readCode();
      case "&":
        return this.#readEntity();
      case "<":
        return this.#readAngle();
      case "*":
      case "_":
      case "~":
        return this.#readRun();
      case "[":
        return this.#openBracket("[");
      case "!":
        if (this.#text[this.#at + 1] === "[") return this.#openBracket("![");
        this.#at++;
        return;
      case ":":
        return this.#readColon();
      case "]":
        return this.#closeBracket();
    }
  }

  /** Puts the text that ends here in a part of its own. */
  #endText(end: number): void {
    if (end > this.#textStart) {
      this.#parts.push({ type: "text", text: this.#text.slice(this.#textStart, end) });
    }
  }

  /** Adds a part that takes the text up to `end`. */
  #add(part: Part, end: number): void {
    this.#endText(this.#at);
    this.#parts.push(part);
    this.#goTo(end);
  }

  /** Goes on after something that is no text. */
  #goTo(end: number): void {
    this.#at = end;
    this.#textStart = end;
  }

  /** The line of the file that the text at `#at` is on. */
  #currentLine(): number {
    this.#line += countLineEnds(this.#text, this.#lineAt, this.#at);
    this.#lineAt = this.#at;
    return this.#line;
  }

  /**
   * The spaces before a line end are of no text (section 3.3, Line ends), and
   * neither are the tabs there. Two spaces or more make a hard break if they
   * stand straight before the line end, with no tab after them.
   * The specification does not say this yet.
   */
  #readLineEnd(): void {
    let end = this.#at;
    while (end > this.#textStart && this.#text[end - 1] === " ") end--;
    const isHard = this.#at - end >= 2;
    while (end > this.#textStart && isSpaceOrTab(this.#text.charCodeAt(end - 1))) end--;
    this.#endText(end);
    this.#parts.push({ type: isHard ? "hardbreak" : "softbreak" });
    this.#goTo(this.#at + 1);
  }

  #readBackslash(): void {
    if (this.#text[this.#at + 1] === "\n") {
      this.#add({ type: "hardbreak" }, this.#at + 2);
    } else if (isEscape(this.#text, this.#at)) {
      this.#endText(this.#at);
      this.#textStart = this.#at + 1;
      this.#at += 2;
    } else {
      this.#at++;
    }
  }

  #readCode(): void {
    const length = runLength(this.#text, this.#at);
    const start = this.#at + length;
    this.#backticks ??= new BacktickRuns(this.#text);
    const end = this.#backticks.find(length, start);
    if (end === undefined) this.#at = start;
    else
      this.#add({ type: "code", text: readCodeSpan(this.#text.slice(start, end)) }, end + length);
  }

  #readEntity(): void {
    const entity = readEntity(this.#text, this.#at);
    if (entity === undefined) this.#at++;
    else this.#add({ type: "text", text: entity.text }, entity.end);
  }

  #readAngle(): void {
    const address = readAddress(this.#text, this.#at);
    if (address !== undefined) {
      const { text, target, end } = address;
      const holds: Link = { type: "link", destination: { target } };
      const line = this.#currentLine();
      this.#add({ type: "opening", line, written: "<", holds, closing: ">" }, end);
      this.#parts.push({ type: "text", text }, { type: "close" });
      this.#bracketsAroundLink = this.#brackets.length;
      return;
    }
    const end = endOfHtml(this.#text, this.#at, this.#finder);
    if (end === undefined) {
      this.#at++;
      return;
    }
    // Each tag and each comment is one error, in the text of an image too, which
    // does not keep it.
    this.#report(
      this.#currentLine(),
      "raw-html",
      "A document holds no HTML: write `\\<` for a `<` that is text, and put markup that is to be shown in a code span.",
    );
    this.#add({ type: "html", text: this.#text.slice(this.#at, end) }, end);
  }

  #readRun(): void {
    const length = runLength(this.#text, this.#at);
    if (this.#text[this.#at] === "~" && length > 2) {
      this.#at += length;
      return;
    }
    this.#add(this.#runs.add(this.#text, this.#at, length), this.#at + length);
  }

  /**
   * A colon that comes after a letter, a digit or a colon starts no directive
   * (section 3.3, Inline directives). What comes before it is the character that
   * is written: after `&#97;` it is a `;`. The specification does not say this yet.
   */
  #readColon(): void {
    const colon = this.#at;
    const before = characterBefore(this.#text, colon);
    const isAfterWord = before !== undefined && (before === 0x3a || isLetterOrDigit(before));
    const nameEnd = isAfterWord ? undefined : endOfDirectiveName(this.#text, colon + 1);
    if (nameEnd === undefined) {
      this.#at++;
      return;
    }
    if (this.#text[nameEnd] === "[") {
      this.#openBracket(this.#text.slice(colon, nameEnd + 1));
      return;
    }
    const block = readAttributes(this.#text, nameEnd);
    if (block === undefined) {
      this.#at = nameEnd;
      return;
    }
    const name = this.#text.slice(colon + 1, nameEnd);
    const holds: Named = { type: "directive", name, attributes: block.attributes };
    const line = this.#currentLine();
    const written = this.#text.slice(colon, block.end);
    this.#add({ type: "opening", line, written, holds, closing: "" }, block.end);
    this.#parts.push({ type: "close" });
  }

  #openBracket(written: string): void {
    const around = this.#brackets.at(-1);
    if (around !== undefined) around.holdsBracket = true;
    const line = this.#currentLine();
    const opening: Opening = { type: "opening", line, written, closing: "]" };
    const start = this.#at + written.length;
    this.#brackets.push({ opening, start, runBefore: this.#runs.last, holdsBracket: false });
    this.#add(opening, start);
  }

  /** Finds out what the brackets are that end here: CommonMark's "look for link or image". */
  #closeBracket(): void {
    const bracket = this.#brackets.pop();
    const depth = this.#brackets.length;
    const isAroundLink = depth < this.#bracketsAroundLink;
    this.#bracketsAroundLink = Math.min(this.#bracketsAroundLink, depth);
    const found = bracket === undefined ? undefined : this.#readAfterBracket(bracket, isAroundLink);
    if (bracket === undefined || found === undefined) {
      this.#at++;
      return;
    }
    const { holds, end } = found;
    this.#runs.pairAfter(bracket.runBefore);
    bracket.opening.holds = holds;
    bracket.opening.closing = this.#text.slice(this.#at, end);
    if (holds.type === "link") this.#bracketsAroundLink = depth;
    this.#add({ type: "close" }, end);
  }

  /** Reads what follows the closing bracket, which says what the brackets hold. */
  #readAfterBracket(
    bracket: Bracket,
    isAroundLink: boolean,
  ): { holds: Link | Named; end: number } | undefined {
    const after = this.#at + 1;
    const { written } = bracket.opening;
    if (written.startsWith(":")) {
      const name = written.slice(1, -1);
      const block: AttributeBlock | undefined = readAttributes(this.#text, after);
      const { attributes, end } = block ?? { attributes: {}, end: after };
      return { holds: { type: "directive", name, attributes }, end };
    }
    const type = written === "[" ? "link" : "image";
    if (type === "link" && isAroundLink) return undefined;
    const destination = readDestination(this.#text, after);
    if (destination !== undefined) return { holds: { type, destination }, end: destination.end };
    const reference = this.#readReference(bracket, after);
    if (reference === undefined) return undefined;
    const { definition, end } = reference;
    return { holds: { type, destination: definition, definition }, end };
  }

  /** Reads a link or an image by reference (section 3.3, Links by reference). */
  #readReference(
    bracket: Bracket,
    after: number,
  ): { definition: Definition; end: number } | undefined {
    const named = readBracketedName(this.#text, after);
    if (named !== undefined) {
      const definition = this.#definitions.find(named.text);
      return definition === undefined ? undefined : { definition, end: named.end };
    }
    if (bracket.holdsBracket) return undefined;
    const name = this.#text.slice(bracket.start, this.#at);
    const definition = canBeName(name) ? this.#definitions.find(name) : undefined;
    if (definition === undefined) return undefined;
    return { definition, end: this.#text.startsWith("[]", after) ? after + 2 : after };
  }

  /** Puts the parts together, now that it is known what each of them is. */
  #build(): void {
    const content = new ContentBuilder(this.#content);
    for (const part of this.#parts) {
      switch (part.type) {
        case "text":
          content.addText(part.text);
          break;
        case "run":
          buildRun(part, content);
          break;
        case "opening":
          buildOpening(part, content);
          break;
        case "close":
          content.close();
          break;
        default:
          content.add(part);
      }
    }
  }
}

function buildRun(run: Run, content: ContentBuilder): void {
  for (let closed = 0; closed < run.closed; closed++) content.close();
  content.addText(run.mark.repeat(run.left));
  for (const marks of run.opened.reverse()) {
    const written = run.mark.repeat(marks);
    const type = run.mark === "~" ? "strike" : marks === 2 ? "strong" : "emph";
    content.open({ type, content: [] }, written, written);
  }
}

function buildOpening(opening: Opening, content: ContentBuilder): void {
  const { line, holds, written, closing } = opening;
  if (holds === undefined) {
    content.addText(written);
    return;
  }
  const inline = inlineOf(holds);
  lineOf.set(inline, line);
  if (inline.type === "image") content.openImage(inline);
  else if (!content.open(inline, written, closing)) return;
  // A link in the text of an image names its definition as well, and one that is
  // nested too deep names none. The specification does not say this yet.
  if (holds.type !== "directive" && holds.definition !== undefined) holds.definition.isUsed = true;
}

/** The link, the image or the directive that a mark starts, with nothing in it yet. */
function inlineOf(holds: Link | Named): Extract<Inline, { type: Link["type"] | "directive" }> {
  if (holds.type === "directive") {
    return { type: "directive", name: holds.name, ...holds.attributes, content: [] };
  }
  const { target, title } = holds.destination;
  const where = title === undefined ? { target } : { target, title };
  if (holds.type === "image") return { type: "image", ...where, alt: "" };
  return { type: "link", ...where, content: [] };
}
