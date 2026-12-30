import type { Report } from "../problem.ts";
import type { InlineDirective } from "../tree.ts";
import { type Entry, isKey } from "./entries.ts";
import type { Parts } from "../parts.ts";
import { quoted } from "../quoted.ts";

/** The inline directives that are form fields (section 3.4). */
type Kind = "field" | "check" | "choice";

/** What the form section can hold for a name. */
interface Field {
  kind: Kind;
  /** The values of a group of choices. */
  values: Set<string>;
  /**
   * Whether the body leaves open which values there can be: a choice of the
   * group has none, or fields of two kinds share the name. The body has the
   * error, and an entry has no second one for its value.
   */
  isUnclear: boolean;
}

/** How each kind is written, for the messages. */
const EXAMPLES: Record<Kind, string> = {
  field: "`:field{name=full-name}`",
  check: "`:check{name=terms}`",
  choice: "`:choice{name=size value=s}`",
};

/** Whether an inline directive is a form field. */
export function isField(name: string): name is Kind {
  return name === "field" || name === "check" || name === "choice";
}

/**
 * The form fields of a body by their names, checked by sections 3.4 and 4.
 * Only an inline directive is a field: a block directive with one of the
 * three names has no meaning.
 * The specification does not say this yet.
 */
export function readFields(directives: Parts["directives"], report: Report): Map<string, Field> {
  const fields = new Map<string, Field>();
  for (const { part, line } of directives) {
    if (isField(part.name)) {
      addField(part.name, part, fields, (message) => report(line, "bad-field", message));
    }
  }
  return fields;
}

/**
 * Adds a field, and says what is wrong with it. Brackets with nothing in them
 * are no content. An empty value of a choice is none, since no entry of the
 * form section can name it. No entry can name one with a space at its start or
 * its end either, but that is no error.
 * The specification does not say this yet.
 */
function addField(
  kind: Kind,
  { content, attrs }: InlineDirective,
  fields: Map<string, Field>,
  bad: (message: string) => void,
): void {
  if (content.length > 0) {
    bad(`A \`${kind}\` has no content: the text that belongs to it stands beside it.`);
  }
  const value = kind === "choice" ? attrs?.["value"] : undefined;
  const lacksValue = kind === "choice" && !value;
  if (lacksValue) bad(`A \`choice\` has a value, as in ${EXAMPLES[kind]}.`);
  const name = attrs?.["name"];
  if (name === undefined) {
    bad(`A \`${kind}\` has a name, as in ${EXAMPLES[kind]}.`);
    return;
  }
  if (!isKey(name)) {
    bad(
      `${quoted(name)} is no name of a field: it is written with small letters, digits and hyphens, and a letter comes first.`,
    );
  }
  const field = fields.get(name);
  if (!field) {
    fields.set(name, { kind, values: new Set(value ? [value] : []), isUnclear: lacksValue });
    return;
  }
  if (field.kind !== "choice" || kind !== "choice") {
    bad(`The name ${quoted(name)} is taken: only choices share a name.`);
  } else if (value && field.values.has(value)) {
    bad(`Another choice with the name ${quoted(name)} has the value ${quoted(value)}.`);
  } else if (value) {
    field.values.add(value);
  }
  field.isUnclear ||= lacksValue || field.kind !== kind;
}

/**
 * Checks the entries of the form section against the fields of the body
 * (sections 2.3 and 4). An entry has one error at most: the value of one that
 * is a second for its name, or that names no field, is not looked at.
 */
export function checkForm(
  entries: readonly Entry[],
  fields: ReadonlyMap<string, Field>,
  report: Report,
): void {
  const filled = new Set<string>();
  for (const { key, value, line } of entries) {
    const field = fields.get(key);
    let mistake: string | undefined;
    if (filled.has(key)) {
      mistake = `The field ${quoted(key)} has another entry, and it has one at most.`;
    } else if (!field) {
      mistake = `The body has no field with the name ${quoted(key)}.`;
    } else {
      mistake = mistakeInValue(field, key, value);
    }
    if (mistake !== undefined) report(line, "bad-form", mistake);
    filled.add(key);
  }
}

/** What is wrong with what is filled in for a field, if anything is. */
function mistakeInValue(field: Field, name: string, value: string): string | undefined {
  if (field.isUnclear) return undefined;
  if (field.kind === "check" && value !== "yes" && value !== "no") {
    return `The value of the check ${quoted(name)} is \`yes\` or \`no\`, and not ${quoted(value)}.`;
  }
  if (field.kind === "choice" && !field.values.has(value)) {
    return `No choice with the name ${quoted(name)} has the value ${quoted(value)}.`;
  }
  return undefined;
}
