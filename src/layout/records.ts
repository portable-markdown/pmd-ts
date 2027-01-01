import { isWholeNumber } from "../digits.ts";
import { isLanguageTag } from "../file/language.ts";
import { quoted } from "../quoted.ts";

/**
 * How many digits a number in a record has at most, whatever it counts, so
 * that every language can hold it.
 * The specification does not say this yet.
 */
const MAXIMAL_DIGITS = 15;

/** The largest value of a feature (section 10.1 of `LAYOUT.md`). */
const MAXIMAL_FEATURE = 4294967295;

/** A kind of value in a record, by section 10.1 of `LAYOUT.md`. */
interface Kind {
  isWritten: (text: string) => boolean;
  /** How it is written, for the middle of a sentence. */
  how: string;
}

/** A number of units: how far across or down a place is. */
const PLACE: Kind = {
  isWritten: (text) => text !== "-0" && isNumber(text.startsWith("-") ? text.slice(1) : text),
  how: `a whole number of units, such as \`70866\` or \`-120\`, with at most ${MAXIMAL_DIGITS} digits`,
};

/**
 * A number of units for a width, a height or the size of a font. It can be
 * zero, and it is not below zero.
 * The specification does not say this yet.
 */
const LENGTH: Kind = {
  isWritten: isNumber,
  how: `a whole number of units from 0, such as \`70866\`, with at most ${MAXIMAL_DIGITS} digits`,
};

/**
 * Which one of several it is: a face, a heading, a comment or a cell. It is
 * written as a number of units is.
 * The specification does not say this yet.
 */
const COUNT: Kind = {
  isWritten: isNumber,
  how: `a whole number, counted from 0, with at most ${MAXIMAL_DIGITS} digits`,
};

/**
 * An id, a name, a value, a target, an asset and the label of a page are words
 * as those of a text are. Only U+0020 is a space, and any other character may
 * stand in a word as it is.
 * The specification does not say this yet.
 */
const WORD: Kind = {
  // With every `\s` and `\\` taken out, a backslash that is left starts neither.
  isWritten: (text) => !text.replace(/\\[s\\]/g, "").includes("\\"),
  how: "text in which a space is written `\\s` and a backslash `\\\\`",
};

/** A target is a word with no control character in it, and a tab is one (section 6.10 of `LAYOUT.md`). */
const TARGET: Kind = {
  isWritten: (text) => WORD.isWritten(text) && !/[\u0000-\u001f\u007f-\u009f]/.test(text),
  how: "text with no control character, in which a space is written `\\s` and a backslash `\\\\`",
};

/** The values of records, by the names that section 10.1 of `LAYOUT.md` gives them. */
const KINDS = {
  x: PLACE,
  y: PLACE,
  baseline: PLACE,
  width: LENGTH,
  height: LENGTH,
  size: LENGTH,
  face: COUNT,
  n: COUNT,
  cell: COUNT,
  asset: WORD,
  id: WORD,
  name: WORD,
  value: WORD,
  target: TARGET,
  word: WORD,
  // Whether a label is the right one takes the style to know.
  label: WORD,
  colour: {
    isWritten: (text) => text.length === 6 && !/[^0-9a-f]/.test(text),
    how: "six hexadecimal digits with letters in lower case, such as `2e6e5a`",
  },
  feature: {
    isWritten: isFeature,
    how: `a tag of four characters, \`=\` and a whole number from 0 to ${MAXIMAL_FEATURE}, such as \`tnum=1\``,
  },
  line: {
    isWritten: (text) => isNumber(text) && text !== "0",
    how: `a line of the body, counted from 1, with at most ${MAXIMAL_DIGITS} digits`,
  },
  tag: {
    isWritten: isLanguageTag,
    how: "a language tag, such as `en` or `pt-BR`",
  },
} satisfies Record<string, Kind>;

type ValueName = keyof typeof KINDS;

/** The values of a record, in their order. */
interface Form {
  values: ValueName[];
  /** A value that may follow them. */
  last?: ValueName;
  /** Values that may follow them any number of times. */
  repeated?: ValueName[];
}

const POINT: ValueName[] = ["x", "y"];
const BOX: ValueName[] = [...POINT, "width", "height"];

/** Every record but `version`. */
const FORMS: ReadonlyMap<string, Form> = new Map<string, Form>([
  ["face", { values: ["asset"] }],
  ["page", { values: ["width", "height", "label"] }],
  ["rect", { values: [...BOX, "colour"] }],
  ["font", { values: ["face", "size", "colour"], repeated: ["feature"] }],
  ["text", { values: ["baseline", "x", "word"], repeated: ["x", "word"] }],
  ["image", { values: [...BOX, "asset"] }],
  ["anchor", { values: [...POINT, "id"] }],
  ["comment", { values: [...BOX, "n"] }],
  ["field", { values: [...BOX, "name"], last: "value" }],
  ["heading", { values: [...POINT, "n"] }],
  ["link", { values: [...BOX, "target"] }],
  ["block", { values: ["line"], last: "cell" }],
  ["marker", { values: ["line"] }],
  ["lang", { values: [], last: "tag" }],
]);

/** Whether a text is a number of a record that is not below zero. */
export function isNumber(text: string): boolean {
  return isWholeNumber(text) && text.length <= MAXIMAL_DIGITS;
}

/** Whether there is a record with this name. */
export function isNameOfRecord(name: string): boolean {
  return name === "version" || FORMS.has(name);
}

/**
 * What is wrong with how a record is written, if anything is. A `choice` with
 * an empty value has no record, since a word has at least one character. The
 * width and the height of a page are above zero.
 * The specification does not say this yet.
 */
export function problemOfRecord(record: string): string | undefined {
  if (record === "") return "A layout section has no empty lines.";
  const [name = "", ...values] = record.split(" ");
  if (name === "" || values.includes("")) {
    return "A record has one space between each two of its parts, and no other spaces.";
  }
  if (name === "version") {
    return "The `version` record is the first line of a layout section, and there is one.";
  }
  const form = FORMS.get(name);
  if (form === undefined) return `There is no record ${quoted(name)} in a layout section.`;
  // The one line that is no line of the body: what follows is of no part of it.
  if (record === "block 0") return undefined;
  const names = namesOfValues(form, values.length);
  if (names === undefined) return `This record is written \`${writtenForm(name, form)}\`.`;
  const wrong = names.findIndex((value, index) => !KINDS[value].isWritten(values[index] ?? ""));
  const value = names[wrong];
  if (value !== undefined) {
    return `The ${value} in this \`${name}\` record is ${KINDS[value].how}, and not ${quoted(values[wrong] ?? "")}.`;
  }
  const isEmptyPage = name === "page" && (values[0] === "0" || values[1] === "0");
  return isEmptyPage ? "The width and the height of a page are above zero." : undefined;
}

/** What each value of a record is, or nothing if the record cannot have so many of them. */
function namesOfValues({ values, last, repeated }: Form, count: number): ValueName[] | undefined {
  const names = [...values];
  if (last && names.length < count) names.push(last);
  while (repeated && names.length < count) names.push(...repeated);
  return names.length === count ? names : undefined;
}

/** The form as section 10.1 of `LAYOUT.md` writes it. */
function writtenForm(name: string, { values, last, repeated }: Form): string {
  const parts = [name, ...values.map((value) => `<${value}>`)];
  if (last) parts.push(`[<${last}>]`);
  if (repeated) parts.push("...");
  return parts.join(" ");
}

/**
 * Whether a word is a feature, `<tag>=<value>` (section 10.1 of `LAYOUT.md`).
 * The tag has four characters from U+0020 to U+007E, and a space and a
 * backslash in it are written as in any word. The value is a whole number from
 * 0 to 4294967295.
 */
function isFeature(text: string): boolean {
  if (!WORD.isWritten(text)) return false;
  const word = text.replace(/\\[s\\]/g, (written) => (written === "\\s" ? " " : "\\"));
  const tag = word.slice(0, 4);
  const value = word.slice(5);
  const isTag = tag.length === 4 && !/[^ -~]/.test(tag) && word[4] === "=";
  return isTag && isNumber(value) && Number(value) <= MAXIMAL_FEATURE;
}
