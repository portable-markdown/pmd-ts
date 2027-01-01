import { readBody } from "./body.ts";
import { type Assets, bytesOf, readAssets } from "./file/assets.ts";
import { checkAttributes } from "./file/attributes.ts";
import { checkComments } from "./file/comments.ts";
import {
  checkSections,
  contentOf,
  isMeantAsFirstLine,
  readVersion,
  type Section,
  splitSections,
} from "./file/container.ts";
import { checkEncoding } from "./file/encoding.ts";
import { type Entry, readEntries } from "./file/entries.ts";
import { checkForm, readFields } from "./file/form.ts";
import { checkIds, idsOf } from "./file/ids.ts";
import { checkMeta } from "./file/meta.ts";
import { checkPageReferences } from "./file/pages.ts";
import { type Content, partsOf } from "./parts.ts";
import { checkTargets } from "./file/targets.ts";
import { decodeUtf8 } from "./file/utf8.ts";
import { checkBlocksForHiddenText, checkSourceForHiddenText } from "./hidden.ts";
import { checkLayout } from "./layout.ts";
import type { Problem, Report } from "./problem.ts";
import { readTables } from "./table.ts";
import type { Document } from "./tree.ts";

/** What a reader finds in a file. */
export interface Reading {
  /**
   * What the file says. It is missing if the sections of the file cannot be
   * told apart. A document that is not valid is here too.
   */
  document?: Document;
  /**
   * Every error, in the order of the lines. With none, the document is valid.
   * What would be told twice of one line is told once.
   */
  problems: Problem[];
  /**
   * The lines of the style section as they are written, with a line feed
   * between two of them. A reader gives them no meaning.
   */
  style?: string;
  /** The lines of the layout section, in the same way. */
  layout?: string;
  /**
   * What follows `%PMD:signature` and a space on its line, and the lines of
   * the section, in the same way. Version 0.1 gives them no meaning.
   */
  signature?: { arguments: string; text: string };
  /** The bytes of the asset with this id, if there is one and it decodes. */
  bytes(id: string): Uint8Array | undefined;
}

/** Reads a PMD file and checks it. It never throws, whatever the source is. */
export function read(source: string | Uint8Array): Reading {
  const problems: Problem[] = [];
  const report: Report = (line, code, message) => {
    // A line can have the same fault a million times, and it is told once.
    const last = problems.at(-1);
    if (last?.line === line && last.message === message) return;
    problems.push({ line, code, message });
  };
  const written = typeof source === "string" ? source : decodeUtf8(source, report);
  const hidden = checkSourceForHiddenText(written, report);
  // Bytes that are not UTF-8 are a `bad-header` already, and hidden text in a
  // line that is meant as the first one is the only error of that line.
  const isFirstLineTold = problems.some(
    ({ line, code }) => line === 1 && (code === "bad-header" || isMeantAsFirstLine(written)),
  );
  const text = checkEncoding(written, report);
  const version = readVersion(text, isFirstLineTold ? () => {} : report);
  const sections = splitSections(text);
  // A file with neither a first line nor a marker is no PMD file, which is one error too.
  if (version !== "" || sections.length > 0) checkSections(text, sections, report);
  const found =
    sections.length > 0
      ? readSections(version, sections, hidden, report)
      : { bytes: () => undefined };
  problems.sort((a, b) => a.line - b.line);
  return { ...found, problems: withoutRepeats(problems) };
}

/**
 * The errors, which are in the order of their lines, without those that say
 * the same of the same line again, as the second tag of `<b>a</b>` would.
 */
function withoutRepeats(problems: readonly Problem[]): Problem[] {
  const told = new Set<string>();
  let lineOfTold = 0;
  return problems.filter(({ line, message }) => {
    if (line !== lineOfTold) told.clear();
    lineOfTold = line;
    if (told.has(message)) return false;
    told.add(message);
    return true;
  });
}

/** `hidden` is the hidden text that the file has as it is written. */
function readSections(
  version: string,
  sections: readonly Section[],
  hidden: ReadonlySet<string>,
  report: Report,
): Omit<Reading, "problems"> {
  const assets = readAssets(sections, report);
  const filesById = new Map(assets.files.toReversed().map((file) => [file.asset.id, file]));
  const style = first(sections, "style");
  const layout = first(sections, "layout");
  const signature = first(sections, "signature");
  if (layout) checkLayout(contentOf(layout), layout.line + 1, assets.named, report);
  return {
    document: {
      pmd: version,
      ...readContent(sections, assets, hidden, report),
      hasStyle: style !== undefined,
      hasLayout: layout !== undefined,
      hasSignature: signature !== undefined,
    },
    ...(style && { style: contentOf(style) }),
    ...(layout && { layout: contentOf(layout) }),
    ...(signature && {
      signature: { arguments: signature.rest.slice(1), text: contentOf(signature) },
    }),
    bytes(id) {
      const file = filesById.get(id);
      return file && bytesOf(file);
    },
  };
}

/**
 * The section with a name. Of two the first counts, one that is out of its
 * place is read like any other, and one that is missing reads as an empty one.
 */
function first(sections: readonly Section[], name: string): Section | undefined {
  return sections.find((section) => section.name === name);
}

/** Reads the meta section, the body, the form and the comments, and checks them by section 4. */
function readContent(
  sections: readonly Section[],
  { files, named }: Assets,
  hidden: ReadonlySet<string>,
  report: Report,
): Pick<Document, "meta" | "body" | "assets" | "form" | "comments"> {
  const formSection = first(sections, "form");
  const commentsSection = first(sections, "comments");
  const meta = readEntries(first(sections, "meta"), "bad-meta", report);
  const body = readText(first(sections, "body"), hidden, report);
  const form = readEntries(formSection, "bad-form", report);
  const comments = readText(commentsSection, hidden, report);

  const elements = [...body.parts.elements, ...comments.parts.elements];
  const links = [...body.parts.links, ...comments.parts.links];
  const ids = idsOf(body.parts.elements);
  checkMeta(meta, report);
  checkIds(elements, report);
  checkAttributes(elements, report);
  checkTargets(links, new Set(named.map(({ id }) => id)), ids, report);
  checkPageReferences(body.parts.directives, ids, report);
  checkForm(form, readFields(body.parts.directives, report), report);
  checkComments(comments, body, report);

  return {
    meta: meta.map(asPair),
    body: body.blocks,
    assets: files.map(({ asset }) => asset),
    ...(formSection && { form: form.map(asPair) }),
    ...(commentsSection && { comments: comments.blocks }),
  };
}

/**
 * Reads the body or the comments section, and every table in it, before any
 * check looks at the tree. The text is given with the line feed of its last
 * line, since each empty line at the end of a code block counts.
 */
function readText(
  section: Section | undefined,
  hidden: ReadonlySet<string>,
  report: Report,
): Content {
  const firstLine = (section?.line ?? 0) + 1;
  const badDirectives = new Set<number>();
  const blocks = readBody(section?.text ?? "", firstLine, (line, code, message) => {
    if (code === "bad-directive") badDirectives.add(line);
    report(line, code, message);
  });
  readTables(blocks, report);
  checkBlocksForHiddenText(blocks, hidden, report);
  return { blocks, parts: partsOf(blocks), firstLine, badDirectives };
}

function asPair({ key, value }: Entry): [key: string, value: string] {
  return [key, value];
}
