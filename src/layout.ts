import { quoted } from "./quoted.ts";
import { isNameOfRecord, isNumber, problemOfRecord } from "./layout/records.ts";
import type { Report } from "./problem.ts";
import type { Asset } from "./tree.ts";

/** The version of the rules of layout that this reader knows (section 1.1 of `LAYOUT.md`). */
const VERSION = "1";

/**
 * The media types of what a layout names (sections 3.5 and 5 of `LAYOUT.md`).
 * The case of the letters does not count, so `font/TTF` is the first of them
 * (section 2.2 of `SPEC.md`).
 */
const FONTS = ["font/ttf", "font/otf"];
const IMAGES = ["image/png", "image/jpeg", "image/svg+xml"];

/** Takes a sentence about what is wrong on a line of the file. */
type Wrong = (line: number, message: string) => void;

/**
 * Checks the form of a layout section (section 10.3 of `LAYOUT.md`), for a
 * layout version that the reader knows. `text` has a line feed between two
 * records and none after the last one, and `line` is the line of the file on
 * which it starts: the one after the `%PMD:layout` marker.
 *
 * The form is what a program needs to paint the pages: that each record is
 * written as section 10.1 says and stands where it can be read, and that the
 * faces and the images are there. What section 10.2 says beyond that is for a
 * program that lays the document out and compares.
 * The specification does not say this yet.
 */
export function checkLayout(
  text: string,
  line: number,
  assets: readonly Asset[],
  report: Report,
): void {
  const [first = "", ...records] = text.split("\n");
  const wrong: Wrong = (at, message) => report(at, "bad-layout", message);
  const version = versionIn(first);
  if (version === undefined) {
    wrong(line, `The first line of a layout section is its version, \`version ${VERSION}\`.`);
  } else if (version !== VERSION) {
    // Another version can have other records, so that nothing after it can be read.
    report(
      line,
      "unsupported-layout",
      `The layout section is written for version ${quoted(version)} of the rules of layout, and this reader knows version \`${VERSION}\`.`,
    );
  } else {
    const layout = new Layout(wrong);
    for (const [index, record] of records.entries()) layout.add(record, line + 1 + index);
    layout.end(line - 1, assets);
  }
}

function versionIn(record: string): string | undefined {
  const [name, version = "", ...more] = record.split(" ", 3);
  return name === "version" && isNumber(version) && more.length === 0 ? version : undefined;
}

/** Follows the records after the version. */
class Layout {
  private faces = 0;
  private hasPage = false;
  /** Whether a font is in force on the page, or an error keeps that from being told. */
  private hasFont = false;
  /** The line of the first record that is on no page. */
  private strayLine: number | undefined;
  /** Each face and each asset that a record names, with the line of the first that does. */
  private readonly facesNamed = new Map<string, number>();
  private readonly fontsNamed = new Map<string, number>();
  private readonly imagesNamed = new Map<string, number>();
  private readonly wrong: Wrong;

  constructor(wrong: Wrong) {
    this.wrong = wrong;
  }

  add(record: string, line: number): void {
    const problem = problemOfRecord(record);
    if (problem === undefined) this.noteNames(record, line);
    else this.wrong(line, problem);
    const [name = ""] = record.split(" ", 1);
    if (name === "face") {
      this.faces += 1;
      if (this.hasPage) {
        this.wrong(line, "The `face` records follow the version, before the first page.");
      }
    } else if (name === "page") {
      this.hasPage = true;
      this.hasFont = false;
    } else if (this.hasPage && record !== "") {
      this.checkFont(name, line);
    } else if (problem === undefined) {
      this.strayLine ??= line;
    }
  }

  /**
   * Checks what takes all the records to know. A layout has at least one page,
   * and with none the error is on the line of the marker. Records before the
   * first page are one error, and so is a face or an asset that is missing,
   * however many records name it.
   * The specification does not say this yet.
   */
  end(markerLine: number, assets: readonly Asset[]): void {
    if (!this.hasPage) {
      this.wrong(markerLine, "A layout has at least one page, and this section has no `page`.");
    } else if (this.strayLine !== undefined) {
      this.wrong(this.strayLine, "This record is on no page: a `page` record stands before it.");
    }
    for (const [face, line] of this.facesNamed) {
      if (Number(face) < this.faces) continue;
      this.wrong(
        line,
        `There is no face ${quoted(face)}: the faces are counted from 0, and their number is ${this.faces}.`,
      );
    }
    // Of two assets with one id, which no valid file has, the first counts.
    const mediaTypes = new Map(assets.toReversed().map(({ id, mediaType }) => [id, mediaType]));
    this.checkAssets(this.fontsNamed, mediaTypes, "font", FONTS);
    this.checkAssets(this.imagesNamed, mediaTypes, "image", IMAGES);
  }

  /**
   * Reports a word or a form field with no font: a page starts with none, so
   * that a `font` record stands before the first of them. It is one error for
   * a page. A record whose name is none may be meant for a font, and has its
   * error for that.
   */
  private checkFont(name: string, line: number): void {
    const needsFont = name === "text" || name === "field";
    if (needsFont && !this.hasFont) {
      this.wrong(line, "There is no `font` record before this one on its page.");
    }
    this.hasFont ||= needsFont || name === "font" || !isNameOfRecord(name);
  }

  private noteNames(record: string, line: number): void {
    // An `image` has five values, and no name stands further on in a record.
    const [name, ...values] = record.split(" ", 6);
    if (name === "font") noteFirst(this.facesNamed, values[0], line);
    if (name === "face") noteFirst(this.fontsNamed, values[0], line);
    if (name === "image") noteFirst(this.imagesNamed, values[4], line);
  }

  /** Reports the assets that the file does not have, or that are of another kind (section 10.3). */
  private checkAssets(
    named: ReadonlyMap<string, number>,
    mediaTypes: ReadonlyMap<string, string>,
    kind: string,
    allowed: readonly string[],
  ): void {
    for (const [id, line] of named) {
      const mediaType = mediaTypes.get(id);
      if (mediaType === undefined) {
        this.wrong(line, `The file has no asset ${quoted(id)}.`);
      } else if (mediaType.includes("/") && !allowed.includes(mediaType.toLowerCase())) {
        // Without a `/` it is no media type, which is an error of the asset itself.
        this.wrong(
          line,
          `The asset ${quoted(id)} is no ${kind}: its media type is ${quoted(mediaType)}.`,
        );
      }
    }
  }
}

function noteFirst(lines: Map<string, number>, name: string | undefined, line: number): void {
  if (name !== undefined && !lines.has(name)) lines.set(name, line);
}
