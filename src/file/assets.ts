import type { Report } from "../problem.ts";
import type { Asset } from "../tree.ts";
import { decodeBase64 } from "./base64.ts";
import { contentOf, type Section } from "./container.ts";
import { quoted } from "../quoted.ts";
import { encodeUtf8 } from "./utf8.ts";

/** An asset, and its content as the file has it. */
export interface EmbeddedFile {
  asset: Asset;
  content: string;
}

/** The assets of a file. */
export interface Assets {
  /** Those that the tree has, with their contents. */
  files: EmbeddedFile[];
  /**
   * Those that something can name. With them are the ones that the tree does
   * not have, as far as their wrong markers tell what they are: the marker has
   * the error, and what names the asset has no second one.
   */
  named: Asset[];
}

/**
 * The assets of a file, checked by section 2.2. Of an asset with a wrong id or
 * a wrong media type the tree has what is written, and one whose marker does
 * not say how it is encoded is not in the tree.
 */
export function readAssets(sections: readonly Section[], report: Report): Assets {
  const assets: Assets = { files: [], named: [] };
  const ids = new Set<string>();
  for (const section of sections) {
    if (section.name !== "asset") continue;
    const asset = readMarker(section, report);
    assets.named.push(asset ?? guessedFrom(section));
    if (!asset) continue;
    if (ids.has(asset.id)) {
      report(
        asset.line,
        "duplicate-asset",
        `The file has another asset with the id ${quoted(asset.id)}.`,
      );
    }
    ids.add(asset.id);
    const content = contentOf(section);
    if (asset.encoding === "base64") checkBase64(asset, content, report);
    assets.files.push({ asset, content });
  }
  return assets;
}

/**
 * What the marker `%PMD:asset <id> <media-type> <encoding>` says (section 2.2),
 * if it can be told. It has one space before each part and nothing after the
 * last one.
 * The specification does not say this yet.
 */
function readMarker(section: Section, report: Report): Asset | undefined {
  const bad = (message: string) => report(section.line, "bad-asset", message);
  const parts = section.arguments?.split(" ") ?? [];
  const [id = "", mediaType = "", encoding = ""] = parts;
  if (parts.length !== 3 || parts.some((part) => part === "" || part.includes("\t"))) {
    bad(
      "The marker of an asset is `%PMD:asset <id> <media-type> <encoding>`, with one space before each part and nothing after the last.",
    );
    return undefined;
  }
  if (!isAssetId(id)) {
    bad(
      `${quoted(id)} is no id of an asset: it is written with small letters, digits, \`.\`, \`_\` and \`-\`, and a letter or a digit comes first.`,
    );
  }
  if (!isMediaType(mediaType)) {
    bad(`${quoted(mediaType)} is no media type, which is written as in \`image/png\`.`);
  }
  if (encoding !== "utf8" && encoding !== "base64") {
    bad(`${quoted(encoding)} is no encoding of an asset, which is \`utf8\` or \`base64\`.`);
    return undefined;
  }
  return { id, mediaType, encoding, line: section.line };
}

/**
 * What a wrong marker is most likely meant to say: the id first, and then the
 * media type. The encoding is not known, and nothing asks for it.
 */
function guessedFrom(section: Section): Asset {
  const words = (section.arguments ?? "").split(/[ \t]/).filter((word) => word !== "");
  const [id = "", mediaType = ""] = words;
  return { id, mediaType, encoding: "utf8", line: section.line };
}

/** `[a-z0-9][a-z0-9._-]*`, as section 2.2 has it. */
function isAssetId(text: string): boolean {
  return /^[a-z0-9]/.test(text) && !/[^a-z0-9._-]/.test(text);
}

/**
 * A media type is a type and a subtype, each written as RFC 6838 says in its
 * section 4.2, with letters of either case and with no parameters. Whether
 * there is such a type is not checked.
 * The specification does not say this yet.
 */
function isMediaType(text: string): boolean {
  const names = text.split("/");
  return (
    names.length === 2 &&
    names.every((name) => /^[A-Za-z0-9]/.test(name) && !/[^A-Za-z0-9!#$&^_.+-]/.test(name))
  );
}

/**
 * An asset in base64 decodes (section 4). If it does not, the error is on the
 * line that is wrong, and not on that of the marker.
 */
function checkBase64(asset: Asset, content: string, report: Report): void {
  const decoded = decodeBase64(content);
  if (decoded instanceof Uint8Array) return;
  report(
    asset.line + 1 + decoded.line,
    "bad-base64",
    `The asset ${quoted(asset.id)} cannot be decoded: ${decoded.why}.`,
  );
}

/** The bytes that an asset stands for, or nothing if it does not decode. */
export function bytesOf({ asset, content }: EmbeddedFile): Uint8Array | undefined {
  if (asset.encoding === "utf8") return encodeUtf8(content);
  const decoded = decodeBase64(content);
  return decoded instanceof Uint8Array ? decoded : undefined;
}
