import { read } from "../../src/index.ts";

/** What a test puts in a file. Each text ends with a line feed or is empty. */
interface Sections {
  meta?: string;
  body?: string;
  /** The sections after the body, with their markers. */
  after?: string;
}

/** A file with these sections. Without a meta entry, the body starts on line 4. */
export function fileWith({ meta = "", body = "", after = "" }: Sections): string {
  return `%PMD-0.1\n%PMD:meta\n${meta}%PMD:body\n${body}${after}%PMD:end\n`;
}

/** The errors of a file, each as its line and its code. */
export function errorsIn(source: string | Uint8Array): string[] {
  return read(source).problems.map(({ line, code }) => `${line} ${code}`);
}

/** The messages of the errors of a file. */
export function messagesIn(source: string | Uint8Array): string[] {
  return read(source).problems.map(({ message }) => message);
}

export function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}
