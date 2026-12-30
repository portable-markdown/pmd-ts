import type { Report } from "../problem.ts";

/** The part of the decoder of the Encoding Standard that is used here. */
declare class TextDecoder {
  constructor(label: "utf-8", options: { fatal: boolean; ignoreBOM: boolean });
  decode(bytes: Uint8Array): string;
}

const LINE_FEED = 0x0a;

/**
 * The text of a file, which is UTF-8 (section 1). A byte order mark is left
 * where it is. Bytes that are not UTF-8 are one error for the file, a
 * `bad-header` on the first line with some, and the text has U+FFFD for them.
 * The specification does not say this yet.
 */
export function decodeUtf8(bytes: Uint8Array, report: Report): string {
  const text = decodeStrictly(bytes);
  if (text !== undefined) return text;
  report(
    firstBrokenLine(bytes),
    "bad-header",
    "This line holds bytes that are not UTF-8, the encoding of every PMD file.",
  );
  return new TextDecoder("utf-8", { fatal: false, ignoreBOM: true }).decode(bytes);
}

/** The text of the bytes, or nothing if they are not UTF-8. */
function decodeStrictly(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** The first line that is not UTF-8, from 1. No character has the byte of a line feed in it. */
function firstBrokenLine(bytes: Uint8Array): number {
  let line = 1;
  let start = 0;
  for (;;) {
    const end = bytes.indexOf(LINE_FEED, start);
    if (end === -1 || decodeStrictly(bytes.subarray(start, end)) === undefined) return line;
    start = end + 1;
    line++;
  }
}

/** The bytes of a text in UTF-8. Half a character, which no file holds, is U+FFFD. */
export function encodeUtf8(text: string): Uint8Array {
  // A unit of UTF-16 takes three bytes at most.
  const bytes = new Uint8Array(text.length * 3);
  let size = 0;
  for (const character of text) {
    let code = character.codePointAt(0) ?? 0;
    if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd;
    if (code < 0x80) {
      bytes[size++] = code;
      continue;
    }
    if (code < 0x800) {
      bytes[size++] = 0xc0 | (code >> 6);
    } else {
      if (code < 0x10000) {
        bytes[size++] = 0xe0 | (code >> 12);
      } else {
        bytes[size++] = 0xf0 | (code >> 18);
        bytes[size++] = 0x80 | ((code >> 12) & 0x3f);
      }
      bytes[size++] = 0x80 | ((code >> 6) & 0x3f);
    }
    bytes[size++] = 0x80 | (code & 0x3f);
  }
  return bytes.slice(0, size);
}
