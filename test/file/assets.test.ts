import { describe, expect, test } from "bun:test";
import { read } from "../../src/index.ts";
import { errorsIn, fileWith, messagesIn, utf8 } from "./files.ts";

/** A file with an asset `a` in base64, whose content starts on line 5. */
function base64(content: string): string {
  return fileWith({ after: `%PMD:asset a text/plain base64\n${content}` });
}

/** The bytes of the asset `a` as text, or nothing if it does not decode. */
function decoded(content: string): string | undefined {
  const bytes = read(base64(content)).bytes("a");
  return bytes && String.fromCharCode(...bytes);
}

describe("the marker of an asset (section 2.2)", () => {
  test("it gives the id, the media type and the encoding", () => {
    const source = fileWith({
      after: "%PMD:asset a.b_c-1 image/svg+xml utf8\n%PMD:asset 0 font/ttf base64\n",
    });
    expect(errorsIn(source)).toEqual([]);
    expect(read(source).document?.assets).toEqual([
      { id: "a.b_c-1", mediaType: "image/svg+xml", encoding: "utf8", line: 4 },
      { id: "0", mediaType: "font/ttf", encoding: "base64", line: 5 },
    ]);
  });

  test.each([
    "%PMD:asset",
    "%PMD:asset ",
    "%PMD:asset a",
    "%PMD:asset a image/png",
    "%PMD:asset a image/png utf8 more",
    "%PMD:asset a image/png utf8 ",
    "%PMD:asset a image/png utf8\t",
    "%PMD:asset  a image/png utf8",
    "%PMD:asset a  image/png utf8",
    "%PMD:asset a image/png ",
    "%PMD:asset\ta image/png utf8",
    "%PMD:asset a\timage/png utf8",
  ])("%j is no marker of an asset, and the asset is left out", (marker) => {
    const source = fileWith({ after: `${marker}\n` });
    expect(errorsIn(source)).toEqual(["4 bad-asset"]);
    expect(messagesIn(source)[0]).toContain("The marker of an asset is `%PMD:asset <id>");
    expect(read(source).document?.assets).toEqual([]);
  });

  test.each(["UTF8", "hex", "base-64"])("%s is no encoding, and the asset is left out", (name) => {
    const source = fileWith({ after: `%PMD:asset a image/png ${name}\n` });
    expect(errorsIn(source)).toEqual(["4 bad-asset"]);
    expect(read(source).document?.assets).toEqual([]);
  });

  test.each(["Logo", "-a", ".a", "_a", "lögo", "a/b", "a:b"])("%s is no id of an asset", (id) => {
    const source = fileWith({ after: `%PMD:asset ${id} image/png utf8\n` });
    expect(errorsIn(source)).toEqual(["4 bad-asset"]);
    expect(read(source).document?.assets).toHaveLength(1);
  });

  test.each(["png", "image/", "/png", "image/png/x", "image/p,ng", "-/-"])(
    "%s is no media type",
    (mediaType) => {
      const source = fileWith({ after: `%PMD:asset a ${mediaType} utf8\n` });
      expect(errorsIn(source)).toEqual(["4 bad-asset"]);
    },
  );

  test("a media type is two names of up to 127 characters, each with a letter or a digit first", () => {
    const errorsFor = (mediaType: string) =>
      errorsIn(fileWith({ after: `%PMD:asset a ${mediaType} utf8\n` }));
    const longest = "a".repeat(127);
    for (const mediaType of ["IMAGE/Png", "3/0", "a/b!#$&^_.+-c", `${longest}/${longest}`]) {
      expect(errorsFor(mediaType), mediaType).toEqual([]);
    }
    for (const mediaType of [`${longest}a/b`, `a/${longest}b`, "+a/b", "a/.b"]) {
      expect(errorsFor(mediaType), mediaType).toEqual(["4 bad-asset"]);
    }
  });

  test("two assets with one id are an error, and the id gives the first", () => {
    const source = fileWith({
      after: "%PMD:asset a a/b utf8\n1\n%PMD:asset b a/b utf8\n%PMD:asset a a/b utf8\n2\n",
    });
    expect(errorsIn(source)).toEqual(["7 duplicate-asset"]);
    expect(read(source).document?.assets).toHaveLength(3);
    expect(read(source).bytes("a")).toEqual(utf8("1"));
  });

  test.each(["a image/png hex", "a  image/png base64", "a\timage/png base64 "])(
    "what names the asset of the marker %j has no second error",
    (marker) => {
      const layout = "%PMD:layout\nversion 1\npage 595276 841890 1\nimage 0 0 1 1 a\n";
      const source = fileWith({
        body: "![x](asset:a) [x](asset:a)\n",
        after: `%PMD:asset ${marker}\n${layout}`,
      });
      expect(errorsIn(source)).toEqual(["5 bad-asset"]);
      expect(errorsIn(source.replaceAll("asset:a", "asset:b"))).toEqual([
        "4 unknown-asset",
        "5 bad-asset",
      ]);
    },
  );
});

describe("an asset in utf8 (section 2.2)", () => {
  /** The bytes of an asset with these lines. */
  const bytesOf = (lines: string) =>
    read(fileWith({ after: `%PMD:asset a text/plain utf8\n${lines}` })).bytes("a");

  test("its bytes are its lines as they are written, with a line feed between two of them", () => {
    expect(bytesOf("ab\n")).toEqual(utf8("ab"));
    expect(bytesOf(" é € 😀 \\\n\n\tend\n")).toEqual(utf8(" é € 😀 \\\n\n\tend"));
  });

  test("one that ends with a line feed has an empty line at its end", () => {
    expect(bytesOf("ab\n\n")).toEqual(utf8("ab\n"));
  });

  test("with no line it has no bytes, and with one empty line it has none", () => {
    expect(bytesOf("")).toEqual(utf8(""));
    expect(bytesOf("\n")).toEqual(utf8(""));
  });

  test("the file reads the same from its bytes", () => {
    const source = fileWith({ after: "%PMD:asset a text/plain utf8\né €\n😀\n" });
    expect(read(utf8(source)).bytes("a")).toEqual(utf8("é €\n😀"));
  });

  test("an id that no asset has gives nothing", () => {
    expect(read(fileWith({})).bytes("a")).toBeUndefined();
  });
});

describe("an asset in base64 (section 2.2)", () => {
  test("it is the standard alphabet, padded, and line breaks are ignored", () => {
    expect(decoded("")).toBe("");
    expect(decoded("QQ==\n")).toBe("A");
    expect(decoded("QUI=\n")).toBe("AB");
    expect(decoded("QUJD\n")).toBe("ABC");
    expect(decoded("QUJDRA==\n")).toBe("ABCD");
    expect(decoded("Q\nUJ\n\nDRA=\n=\n")).toBe("ABCD");
    expect(decoded("+/+/\n")).toBe("\u{FB}\u{FF}\u{BF}");
  });

  test("every byte comes back", () => {
    const all = String.fromCharCode(...Array.from({ length: 256 }, (_, byte) => byte));
    expect(decoded(`${btoa(all)}\n`)).toBe(all);
  });

  test.each([
    { content: "not*base64\n", line: 5, why: "`*` is no character of base64" },
    { content: "QUJD\nQU D\n", line: 6, why: "` ` is no character of base64" },
    { content: "-_-_\n", line: 5, why: "`-` is no character of base64" },
    { content: "QUJD😀\n", line: 5, why: "`😀` is no character of base64" },
    { content: "QQ==\nQQ==\n", line: 6, why: "something follows the `=` that ends it" },
    {
      content: "QR==\n",
      line: 5,
      why: "the character before the `=` has bits that are of no byte and not 0",
    },
    {
      content: "QUJDQUJ\n=\n",
      line: 5,
      why: "the character before the `=` has bits that are of no byte and not 0",
    },
  ])("$content is not base64", ({ content, line, why }) => {
    expect(errorsIn(base64(content))).toEqual([`${line} bad-base64`]);
    expect(messagesIn(base64(content))).toEqual([`The asset \`a\` cannot be decoded: ${why}.`]);
    expect(decoded(content)).toBeUndefined();
  });

  test.each(["QQ\n", "QQ=\n", "Q===\n", "QUJD====\n", "=\n", "QUJDR\n"])(
    "%j is not padded to a multiple of four characters",
    (content) => {
      expect(errorsIn(base64(content))).toEqual(["5 bad-base64"]);
      expect(errorsIn(base64(`QUJD\n${content}\n`))).toEqual(["6 bad-base64"]);
      expect(decoded(content)).toBeUndefined();
    },
  );
});
