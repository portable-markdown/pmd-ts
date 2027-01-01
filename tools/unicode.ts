// Writes src/data/unicode.ts from three files of the Unicode Character
// Database, DerivedGeneralCategory.txt, DerivedCoreProperties.txt and
// CaseFolding.txt:
//
//     bun tools/unicode.ts <folder>

const version = "16.0.0";

const [folder] = Bun.argv.slice(2);
if (folder === undefined) throw new Error("usage: bun tools/unicode.ts <folder>");

/** The fields of each line of a file of the database, without the comments. */
async function readFields(name: string): Promise<string[][]> {
  const text = await Bun.file(`${folder}/${name}.txt`).text();
  if (!text.startsWith(`# ${name}-${version}.txt`)) {
    throw new Error(`${name}.txt is not of Unicode ${version}`);
  }
  return text
    .split("\n")
    .map((line) => (line.split("#")[0] ?? "").split(";").map((field) => field.trim()))
    .filter((fields) => fields.length > 1);
}

const fromHex = (digits: string | undefined): number => Number.parseInt(digits ?? "", 16);
const toHex = (value: number): string => `${value < 0 ? "-" : ""}0x${Math.abs(value).toString(16)}`;

const categories = await readFields("DerivedGeneralCategory");
const properties = await readFields("DerivedCoreProperties");

/** The lines whose second field, the name of a category or a property, fits the pattern. */
function linesOf(lines: readonly string[][], pattern: RegExp): string[][] {
  return lines.filter(([, name]) => pattern.test(name ?? ""));
}

/** The first and the last character of every range that the lines give, taken together. */
function rangesOf(lines: readonly string[][]): number[] {
  const found = lines
    .map(([range]) => {
      const [first, last] = (range ?? "").split("..");
      return { first: fromHex(first), last: fromHex(last ?? first) };
    })
    .sort((a, b) => a.first - b.first);
  const joined: { first: number; last: number }[] = [];
  for (const range of found) {
    const previous = joined.at(-1);
    if (previous !== undefined && range.first <= previous.last + 1) {
      previous.last = Math.max(previous.last, range.last);
    } else {
      joined.push({ ...range });
    }
  }
  return joined.flatMap(({ first, last }) => [first, last]);
}

interface Run {
  first: number;
  last: number;
  step: number;
  distance: number;
}

/**
 * The case folding of single characters to single characters. Letters that
 * follow each other mostly fold over the same distance, each of them or
 * every second one, so that a few runs hold them all.
 */
function foldingRuns(mappings: readonly { from: number; to: number }[]): Run[] {
  const runs: Run[] = [];
  for (const { from, to } of mappings) {
    const run = runs.at(-1);
    const gap = run === undefined ? 0 : from - run.last;
    const goesOn = run !== undefined && run.distance === to - from;
    if (goesOn && gap === run.step) {
      run.last = from;
    } else if (goesOn && run.first === run.last && gap <= 2) {
      run.last = from;
      run.step = gap;
    } else {
      runs.push({ first: from, last: from, step: 1, distance: to - from });
    }
  }
  return runs;
}

const foldings = await readFields("CaseFolding");
const single = foldings
  .filter(([, status]) => status === "C")
  .map(([from, , to]) => ({ from: fromHex(from), to: fromHex(to) }));
const several = foldings
  .filter(([, status]) => status === "F")
  .map(([from, , to]) => ({ from: fromHex(from), to: (to ?? "").split(" ").map(fromHex) }));

/** Puts what is listed on lines of at most 100 characters. */
function inLines(items: readonly string[]): string {
  const lines: string[] = [];
  let line = " ";
  for (const item of items) {
    if (line.length + item.length + 2 > 100) {
      lines.push(line);
      line = " ";
    }
    line += ` ${item},`;
  }
  return [...lines, line].join("\n");
}

const numbers = (values: readonly number[]): string => inLines(values.map(toHex));

const runs = foldingRuns(single).flatMap(({ first, last, step, distance }) => [
  first,
  last,
  step,
  distance,
]);

await Bun.write(
  `${import.meta.dir}/../src/data/unicode.ts`,
  `// Written by tools/unicode.ts. It is not changed by hand.
//
// From the data of Unicode ${version}, © 2024 Unicode, Inc.
// For its terms of use see https://www.unicode.org/terms_of_use.html

// The tables of characters hold the first and the last of each range, one
// range after the other.

/** The characters of the general category Zs. */
export const spaces: readonly number[] = [
${numbers(rangesOf(linesOf(categories, /^Zs$/)))}
];

/** The characters of the general categories P and S. */
export const punctuation: readonly number[] = [
${numbers(rangesOf(linesOf(categories, /^[PS]/)))}
];

/**
 * The characters that cannot be seen: those of the general categories Cc and Z,
 * and those with the property Default_Ignorable_Code_Point.
 */
export const unseen: readonly number[] = [
${numbers(rangesOf([...linesOf(categories, /^(Cc|Z.)$/), ...linesOf(properties, /^Default_Ignorable_Code_Point$/)]))}
];

/**
 * The case folding of characters that fold to one character. Every four
 * numbers are the first and the last character of a run, how far each is
 * from the next, and how far each is from what it folds to.
 */
export const foldingToOne: readonly number[] = [
${numbers(runs)}
];

/** The case folding of characters that fold to more than one. */
export const foldingToMore: readonly (readonly [number, ...number[]])[] = [
${inLines(several.map(({ from, to }) => `[${[from, ...to].map(toHex).join(", ")}]`))}
];
`,
);
console.log(`${single.length} foldings to one character, ${several.length} to more`);
