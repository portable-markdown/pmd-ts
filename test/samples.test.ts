import { describe, expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { read, type Reading } from "../src/index.ts";

const SAMPLES = `${import.meta.dir}/../spec/samples`;

function namesIn(folder: string): string[] {
  return readdirSync(folder)
    .filter((name) => name.endsWith(".pmd"))
    .sort();
}

async function readFile(name: string): Promise<Reading> {
  return read(await Bun.file(`${SAMPLES}/${name}`).bytes());
}

describe("the samples of the specification", () => {
  const valid = namesIn(SAMPLES);
  const invalid = namesIn(`${SAMPLES}/invalid`);

  test("they are all here", () => {
    expect(valid).toEqual(["article.pmd", "form.pmd", "invoice.pmd", "minimal.pmd", "report.pmd"]);
    expect(invalid).toHaveLength(25);
  });

  test.each(valid)("%s is valid", async (name) => {
    expect((await readFile(name)).problems).toEqual([]);
  });

  test.each(invalid)("invalid/%s has the error it is named after, and no other", async (name) => {
    const { problems, document } = await readFile(`invalid/${name}`);
    expect(problems.map(({ code }) => `${code}.pmd`)).toEqual([name]);
    expect(document === undefined).toBe(false);
  });

  test("the text of a file reads as its bytes do", async () => {
    for (const name of valid) {
      const text = await Bun.file(`${SAMPLES}/${name}`).text();
      expect(read(text).document).toEqual((await readFile(name)).document);
    }
  });

  test("minimal.pmd has the tree that the project gives for it", async () => {
    expect((await readFile("minimal.pmd")).document).toEqual({
      pmd: "0.1",
      meta: [["title", "Hello"]],
      body: [
        { type: "heading", line: 5, level: 1, content: [{ type: "text", text: "Hello" }] },
        { type: "paragraph", line: 7, content: [{ type: "text", text: "A single paragraph." }] },
      ],
      assets: [],
      hasStyle: false,
      hasLayout: false,
      hasSignature: false,
    });
  });
});
