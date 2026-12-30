import type { Report } from "../problem.ts";
import type { Attributes } from "../tree.ts";
import type { Placed } from "../parts.ts";
import { quoted } from "../quoted.ts";

/**
 * Whether a text has the shape of a language tag such as `en` or `pt-BR`
 * (section 2.1): two or three letters, then any number of parts of one to
 * eight letters or digits, each after a hyphen. The letters are A to Z and a
 * to z, and the digits 0 to 9.
 * The specification does not say this yet.
 */
export function isLanguageTag(text: string): boolean {
  const [language = "", ...parts] = text.split("-");
  return /^[A-Za-z]{2,3}$/.test(language) && parts.every((part) => /^[A-Za-z0-9]{1,8}$/.test(part));
}

/** Checks the `lang` attribute, which means the same on every element (section 3.2). */
export function checkLanguages(elements: readonly Placed<Attributes>[], report: Report): void {
  for (const { part, line } of elements) {
    const lang = part.attrs?.["lang"];
    if (lang !== undefined && !isLanguageTag(lang)) {
      report(line, "bad-attribute", notALanguage(lang));
    }
  }
}

/** What is wrong with a `lang` that is no language tag. */
export function notALanguage(text: string): string {
  return `${quoted(text)} is no language tag, which is written as in \`en\` or \`pt-BR\`.`;
}
