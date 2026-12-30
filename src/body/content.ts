import type { Inline } from "../tree.ts";

/**
 * How deep emphasis, struck text, links and inline directives may nest (section
 * 5). It is counted from the outside, once it is known what pairs with what,
 * and images do not count. The specification does not say this yet.
 */
const deepestNesting = 32;

/** An inline that holds inlines. */
export type Element = Extract<Inline, { content: Inline[] }>;

type Image = Extract<Inline, { type: "image" }>;

/** An element or an image that has started, and what is to be done where it ends. */
type Open =
  /** An element: what stands after it goes in here again. */
  | { type: "element"; around: Inline[] }
  /** An element that is nested too deep: its marks are text. */
  | { type: "text"; closing: string }
  | { type: "image"; image: Image | undefined };

/**
 * Puts the inlines of a text together, from its start to its end. In an image
 * only their text is kept, which is its alternative text: that of code, of
 * directives and of other images too, a space for a line end, and nothing of
 * HTML. The specification does not say this yet.
 */
export class ContentBuilder {
  #content: Inline[];
  readonly #open: Open[] = [];
  #depth = 0;
  /** The outermost image that is open. */
  #image: Image | undefined;

  /** The inlines go to `content`. */
  constructor(content: Inline[]) {
    this.#content = content;
  }

  addText(text: string): void {
    if (text === "") return;
    if (this.#image !== undefined) {
      this.#image.alt += text;
      return;
    }
    const last = this.#content.at(-1);
    if (last?.type === "text") last.text += text;
    else this.#content.push({ type: "text", text });
  }

  /** Adds an inline that holds no others. */
  add(inline: Inline): void {
    if (this.#image === undefined) this.#content.push(inline);
    else this.addText(plainText(inline));
  }

  /**
   * Starts an element. `opening` and `closing` are the marks around it as they
   * are written, with the target of a link. If the element is nested too deep,
   * they are text, its content is of the element around it, and this gives
   * `false`. The specification does not say this yet.
   */
  open(element: Element, opening: string, closing: string): boolean {
    if (this.#depth === deepestNesting) {
      this.addText(opening);
      this.#open.push({ type: "text", closing });
      return false;
    }
    this.add(element);
    this.#open.push({ type: "element", around: this.#content });
    this.#content = element.content;
    this.#depth++;
    return true;
  }

  openImage(image: Image): void {
    const isOutermost = this.#image === undefined;
    this.#open.push({ type: "image", image: isOutermost ? image : undefined });
    if (isOutermost) this.#image = image;
  }

  /** Ends the element or the image that started last. */
  close(): void {
    const open = this.#open.pop();
    if (open?.type === "text") {
      this.addText(open.closing);
    } else if (open?.type === "element") {
      this.#content = open.around;
      this.#depth--;
    } else if (open?.image !== undefined) {
      this.#image = undefined;
      this.#content.push(open.image);
    }
  }
}

/** What an inline in an image says in the alternative text. */
function plainText(inline: Inline): string {
  if (inline.type === "code") return inline.text;
  return inline.type === "softbreak" || inline.type === "hardbreak" ? " " : "";
}
