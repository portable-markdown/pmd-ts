import { quoted } from "../quoted.ts";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const LINE_FEED = 0x0a;
const PADDING = 0x3d;

/** The six bits that each ASCII character stands for, or -1 for one that is not in the alphabet. */
const SIX_BITS = new Int8Array(128).map((_, unit) => ALPHABET.indexOf(String.fromCharCode(unit)));

/** Why a text is not base64, and on which of its lines, counted from 0. */
export interface NotBase64 {
  line: number;
  why: string;
}

/**
 * The bytes that a text in base64 stands for, by section 2.2: the standard
 * alphabet, padded, with line breaks that say nothing.
 */
export function decodeBase64(text: string): Uint8Array | NotBase64 {
  const bytes = new Uint8Array(Math.ceil((text.length * 3) / 4));
  let size = 0;
  let lineFeeds = 0;
  // The line of the last character that is no line feed.
  let line = 0;
  let digits = 0;
  let padding = 0;
  let bits = 0;
  for (let at = 0; at < text.length; at++) {
    const unit = text.charCodeAt(at);
    if (unit === LINE_FEED) {
      lineFeeds++;
      continue;
    }
    if (unit === PADDING) {
      if (padding === 0 && hasBitsLeft(bits, digits)) {
        return { line, why: "the character before the `=` has bits that are of no byte and not 0" };
      }
      line = lineFeeds;
      padding++;
      continue;
    }
    line = lineFeeds;
    const six = SIX_BITS[unit] ?? -1;
    if (six === -1) return { line, why: `${quotedAt(text, at)} is no character of base64` };
    if (padding > 0) return { line, why: "something follows the `=` that ends it" };
    digits++;
    bits = ((bits << 6) | six) & 0xffff;
    // Four characters are three bytes: each but the first of them completes one.
    const place = digits % 4;
    if (place !== 1) bytes[size++] = bits >> (((4 - place) % 4) * 2);
  }
  if (padding > 2 || (digits + padding) % 4 !== 0) {
    return { line, why: "it is not filled up with `=` to a multiple of four characters" };
  }
  return bytes.slice(0, size);
}

/**
 * Whether the last character before the padding has bits that make no byte
 * and are not zero. RFC 4648 has encoders write zeros there (section 3.5 of
 * it). So `QQ==` is the byte of `A`, and `QR==` is no base64.
 * The specification does not say this yet.
 */
function hasBitsLeft(bits: number, digits: number): boolean {
  const left = ((4 - (digits % 4)) % 4) * 2;
  return (bits & ((1 << left) - 1)) !== 0;
}

/** The character at a place, which can take two units of UTF-16, as a message quotes it. */
function quotedAt(text: string, at: number): string {
  return quoted(String.fromCodePoint(text.codePointAt(at) ?? 0));
}
