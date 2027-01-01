import type { Report } from "../problem.ts";
import type { Attributes } from "../tree.ts";
import type { Placed } from "../parts.ts";
import { quoted } from "../quoted.ts";
import { isLanguageTag, notALanguage } from "./language.ts";

/**
 * Checks the three keys that mean the same in every attribute block (sections
 * 3.2 and 4). An `id` and a `class` that say what they have to are an id and
 * classes in the tree, so that either is an error if it is still a key there.
 */
export function checkAttributes(elements: readonly Placed<Attributes>[], report: Report): void {
  for (const { part, line } of elements) {
    const bad = (message: string) => report(line, "bad-attribute", message);
    const { id, class: classes, lang } = part.attrs ?? {};
    if (id !== undefined) bad(part.id === undefined ? notAnId(id) : hasAnId(part.id));
    if (classes !== undefined) bad(notClasses(classes));
    if (lang !== undefined && !isLanguageTag(lang)) bad(notALanguage(lang));
  }
}

function hasAnId(id: string): string {
  return `An element has one id, and this one has ${quoted(`#${id}`)} and the attribute \`id\` as well.`;
}

function notAnId(text: string): string {
  return `${quoted(text)} is no id: one is made of letters, digits, \`_\`, \`:\` and \`-\`, as in \`id=results\`.`;
}

/** What is wrong with a `class` that holds something else than classes. */
export function notClasses(text: string): string {
  return `${quoted(text)} are no classes: each is made of letters, digits, \`_\`, \`:\` and \`-\`, and spaces stand between them, as in \`class="wide framed"\`.`;
}
