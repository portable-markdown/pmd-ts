import type { Report } from "../problem.ts";

const BYTE_ORDER_MARK = "\u{FEFF}";

/**
 * Checks how the characters of a file are written (section 1), and gives its
 * text as it is read. A byte order mark is a `bad-header`, and is left out.
 * Any other control character than a carriage return is kept: but for the tab
 * and the line feed it is hidden text (section 4).
 */
export function checkEncoding(written: string, report: Report): string {
  let text = written;
  if (text.startsWith(BYTE_ORDER_MARK)) {
    report(1, "bad-header", "The file starts with a byte order mark, which no PMD file has.");
    text = text.slice(BYTE_ORDER_MARK.length);
  }
  if (!text.includes("\r")) return text;
  const lines = text.split("\n");
  reportCarriageReturns(lines, report);
  return lines.map(withoutCarriageReturns).join("\n");
}

/**
 * After the error, the carriage returns at the end of a line are read as if
 * they were not there, whether it is one or more. Any other one is a character
 * that ends no line.
 */
function withoutCarriageReturns(line: string): string {
  let end = line.length;
  while (line[end - 1] === "\r") end--;
  return line.slice(0, end);
}

/**
 * Most often all lines of a file end with CR LF, so there is one error for the
 * file, on the first line with a carriage return.
 */
function reportCarriageReturns(lines: readonly string[], report: Report): void {
  const wrong = lines.flatMap((line, index) => (line.includes("\r") ? [index + 1] : []));
  const others = wrong.length - 1;
  const where = others === 0 ? "This line has" : `This line and ${others} more have`;
  report(
    wrong[0] ?? 1,
    "carriage-return",
    `${where} a carriage return, and lines end with a line feed alone.`,
  );
}
