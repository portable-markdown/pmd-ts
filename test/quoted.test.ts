import { describe, expect, test } from "bun:test";
import { quoted } from "../src/quoted.ts";

describe("a piece of the file in a message", () => {
  test("it is between backticks as it is written", () => {
    expect(quoted("up 12% é 😀")).toBe("`up 12% é 😀`");
  });

  test("it is cut after 60 characters, and never inside a character", () => {
    expect(quoted("a".repeat(60))).toBe(`\`${"a".repeat(60)}\``);
    expect(quoted("a".repeat(61))).toBe(`\`${"a".repeat(60)}…\``);
    expect(quoted(`${"a".repeat(59)}😀`)).toBe(`\`${"a".repeat(59)}…\``);
  });

  test("a control character is not in it", () => {
    expect(quoted("a\tb\u0000\u001b\u0085")).toBe("`a\u{FFFD}b\u{FFFD}\u{FFFD}\u{FFFD}`");
  });

  test("an empty one is seen", () => {
    expect(quoted("")).toBe('`""`');
  });
});
