import type { Report } from "../problem.ts";
import { isDate, notADate } from "./date.ts";
import type { Entry } from "./entries.ts";
import { isLanguageTag, notALanguage } from "./language.ts";

/** The keys that a file has at most one entry for (section 2.1). */
const ONCE: ReadonlySet<string> = new Set(["title", "date", "lang", "subject"]);

/**
 * Checks the entries whose keys have a fixed meaning (sections 2.1 and 4). An
 * entry that is one too many has that error alone, whatever its value is.
 */
export function checkMeta(entries: readonly Entry[], report: Report): void {
  const seen = new Set<string>();
  for (const { key, value, line } of entries) {
    const bad = (message: string) => report(line, "bad-meta", message);
    if (ONCE.has(key) && seen.has(key)) {
      bad(`The file has another \`${key}\` above, and it has one at most.`);
    } else if (key === "date" && !isDate(value)) {
      bad(notADate(value));
    } else if (key === "lang" && !isLanguageTag(value)) {
      bad(notALanguage(value));
    }
    seen.add(key);
  }
}
