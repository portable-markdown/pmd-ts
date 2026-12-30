import type { Code, Report } from "../problem.ts";
import type { Parts } from "../parts.ts";
import { quoted } from "../quoted.ts";

/**
 * How the target of an asset starts (section 4). It is written in small letters
 * only: `ASSET:` is a scheme like any other.
 * The specification does not say this yet.
 */
const ASSET = "asset:";

/** What is wrong with a target. */
type Mistake = { code: Code; message: string } | undefined;

/**
 * Checks the targets of links and images (section 4). `assets` are the ids of
 * the assets of the file, and `ids` those of the body, for the links of the
 * comments too.
 */
export function checkTargets(
  links: Parts["links"],
  assets: ReadonlySet<string>,
  ids: ReadonlySet<string>,
  report: Report,
): void {
  const inLink = once((target) => mistakeInLink(target, assets, ids));
  const inImage = once((target) => mistakeInImage(target, assets));
  for (const { part, line } of links) {
    const mistake = part.type === "image" ? inImage(part.target) : inLink(part.target);
    if (mistake) report(line, mistake.code, mistake.message);
  }
}

/** Looks at each target once: thousands of links can have the long target of one definition. */
function once(look: (target: string) => Mistake): (target: string) => Mistake {
  const seen = new Map<string, Mistake>();
  return (target) => {
    if (!seen.has(target)) seen.set(target, look(target));
    return seen.get(target);
  };
}

/**
 * The target of an image is an asset of the file (section 4), which can have
 * any media type.
 * The specification does not say this yet.
 */
function mistakeInImage(target: string, assets: ReadonlySet<string>): Mistake {
  if (target.startsWith(ASSET)) return mistakeInAsset(target, assets);
  return {
    code: "external-image",
    message: `The target of an image is \`asset:<id>\`, for an asset of the file, and not ${quoted(target)}.`,
  };
}

/**
 * The target of a link is an asset, an id of the body or an address with a
 * scheme (section 4). The id is all that follows the `#`, as it is written:
 * nothing in it is decoded, and `#` alone names an id that nothing has.
 * The specification does not say this yet.
 */
function mistakeInLink(
  target: string,
  assets: ReadonlySet<string>,
  ids: ReadonlySet<string>,
): Mistake {
  if (target.startsWith(ASSET)) return mistakeInAsset(target, assets);
  if (target.startsWith("#")) {
    const id = target.slice(1);
    if (ids.has(id)) return undefined;
    return { code: "unknown-id", message: `Nothing in the body has the id ${quoted(id)}.` };
  }
  if (hasScheme(target)) return undefined;
  return {
    code: "relative-link",
    message: `The target ${quoted(target)} is neither a place in the body, such as \`#id\`, nor an address with a scheme, such as \`https:\`.`,
  };
}

function mistakeInAsset(target: string, assets: ReadonlySet<string>): Mistake {
  const id = target.slice(ASSET.length);
  if (assets.has(id)) return undefined;
  return { code: "unknown-asset", message: `The file has no asset with the id ${quoted(id)}.` };
}

/**
 * Whether a target starts with a URL scheme and a colon. A scheme is what RFC
 * 3986 says in its section 3.1, so one letter is enough, and nothing is asked
 * of what follows the colon.
 * The specification does not say this yet.
 */
function hasScheme(target: string): boolean {
  const colon = target.indexOf(":");
  return colon > 0 && /^[A-Za-z]/.test(target) && !/[^A-Za-z0-9+.-]/.test(target.slice(0, colon));
}
