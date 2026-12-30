// Writes src/data/invisible.ts from two files of the Unicode Character
// Database, DerivedCoreProperties.txt and PropList.txt:
//
//     bun tools/invisible.ts <folder>

const version = "16.0.0";

const [folder] = Bun.argv.slice(2);
if (folder === undefined) throw new Error("usage: bun tools/invisible.ts <folder>");

/** Every character that has a property, by the file of the database that lists it. */
async function charactersWith(property: string, name: string): Promise<Set<number>> {
  const text = await Bun.file(`${folder}/${name}.txt`).text();
  if (!text.startsWith(`# ${name}-${version}.txt`)) {
    throw new Error(`${name}.txt is not of Unicode ${version}`);
  }
  const characters = new Set<number>();
  for (const line of text.split("\n")) {
    const [range = "", listed = ""] = (line.split("#")[0] ?? "").split(";");
    if (listed.trim() !== property) continue;
    const [first = "", last = first] = range.trim().split("..");
    const end = Number.parseInt(last, 16);
    for (let character = Number.parseInt(first, 16); character <= end; character++) {
      characters.add(character);
    }
  }
  if (characters.size === 0) throw new Error(`${name}.txt does not list ${property}`);
  return characters;
}

const ignorable = await charactersWith("Default_Ignorable_Code_Point", "DerivedCoreProperties");
const ofDirection = await charactersWith("Bidi_Control", "PropList");
const invisible = [...ignorable]
  .filter((character) => !ofDirection.has(character))
  .sort((a, b) => a - b);

const ranges: { first: number; last: number }[] = [];
for (const character of invisible) {
  const previous = ranges.at(-1);
  if (previous?.last === character - 1) previous.last = character;
  else ranges.push({ first: character, last: character });
}

const toHex = (character: number): string => `0x${character.toString(16)}`;

await Bun.write(
  `${import.meta.dir}/../src/data/invisible.ts`,
  `// Written by tools/invisible.ts. It is not changed by hand.
//
// From the data of Unicode ${version}, © 2024 Unicode, Inc.
// For its terms of use see https://www.unicode.org/terms_of_use.html

/**
 * The invisible characters (section 4 of the specification, Hidden text): those
 * with the property Default_Ignorable_Code_Point and without the property
 * Bidi_Control. Each pair is the first and the last character of a range.
 */
export const invisible: readonly (readonly [first: number, last: number])[] = [
${ranges.map(({ first, last }) => `  [${toHex(first)}, ${toHex(last)}],`).join("\n")}
];
`,
);
console.log(`${invisible.length} characters in ${ranges.length} ranges`);
