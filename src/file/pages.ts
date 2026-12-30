import type { Report } from "../problem.ts";
import type { Parts } from "../parts.ts";
import { quoted } from "../quoted.ts";

/**
 * Checks the page references of the body (sections 3.4 and 4). `ids` are the
 * ids of the body. Brackets with nothing in them are no content, and an empty
 * `of` names an id that nothing has. Only an inline directive is a page
 * reference: a block directive with the name `page` has no meaning.
 * The specification does not say this yet.
 */
export function checkPageReferences(
  directives: Parts["directives"],
  ids: ReadonlySet<string>,
  report: Report,
): void {
  for (const { part, line } of directives) {
    if (part.name !== "page") continue;
    if (part.content.length > 0) {
      report(
        line,
        "bad-directive",
        "A page reference has no content: its text is the label of the page, which comes from layout.",
      );
    }
    const id = part.attrs?.["of"];
    if (id === undefined) {
      report(
        line,
        "bad-directive",
        "A page reference names the element whose page it stands for, as in `:page{of=results}`.",
      );
    } else if (!ids.has(id)) {
      report(line, "unknown-id", `Nothing in the body has the id ${quoted(id)}.`);
    }
  }
}
