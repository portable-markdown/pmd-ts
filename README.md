# A reader for Portable Markdown

Portable Markdown (PMD) is a document format in one text file: Markdown with tables, forms and comments, and with the styles, the images and the fonts of the document in the same file. This package reads a `.pmd` file. It gives the tree of the document, and every error in it.

It reads version 0.1 of the format as [`SPEC.md`](https://github.com/portable-markdown/spec/blob/main/SPEC.md) describes it, and it was [written from that text](#written-from-the-specification), not from another program. It is TypeScript that uses no other package, and nothing of what it runs in but `TextDecoder`, so it runs in a browser as well as on a server.

## Getting it

The package is not on npm yet. With [Bun](https://bun.sh), this makes it from a clone:

```sh
git clone https://github.com/portable-markdown/pmd-ts.git
cd pmd-ts
bun install
bun run build
```

`bun add ../pmd-ts` or `npm install ../pmd-ts`, with the path to that clone, then adds it to a project.

## Reading a file

```ts
import { read, textOf } from "@portable-markdown/reader";

const source = `%PMD-0.1
%PMD:meta
title: Third quarter
%PMD:body
# Results {#results}

Revenue grew in *every* region.

## Outlook

See [the results](#results) and [the plan](plan.pmd).
%PMD:end
`;

const { document, problems } = read(source);

for (const block of document?.body ?? []) {
  if (block.type === "heading") console.log(`${block.line}: ${textOf(block.content)}`);
}
for (const { line, code, message } of problems) {
  console.log(`line ${line}, ${code}: ${message}`);
}
```

This prints the outline of the document, and what is wrong with it:

```text
5: Results
9: Outlook
line 11, relative-link: The target `plan.pmd` is neither a place in the body, such as `#id`, nor an address with a scheme, such as `https:`.
```

`read` takes the text of a file, or its bytes as a `Uint8Array`. Give it the bytes if you have them: it then finds a file that is not UTF-8. It never throws, whatever the file is.

## What it gives

| Key | Value |
|:--|:--|
| `document` | The tree of the document. A file with errors has one too, with all that can be told. It is missing only if the file has no sections. |
| `problems` | Every error, in the order of the lines. An error that a line has twice is given once. A document is valid if there is none. |
| `bytes(id)` | The bytes of the embedded file with this id. It gives `undefined` if there is no such file, or if it does not decode. |
| `style`, `layout` | The text of these sections, if the file has them. The line feed that ends the last line is not in it. |
| `signature` | The arguments and the text of the signature section, if the file has one. The text ends in the same way. |

An error has a `line`, counted from 1, a `code` such as `unknown-asset`, and a `message` for the author of the file. The codes are those of [section 4 of the specification](https://github.com/portable-markdown/spec/blob/main/SPEC.md#4-validity), with a few more for a file whose sections are not in order.

## The tree

The tree is plain data, so `JSON.stringify` gives all of it. The package exports its types, which describe every part. They are in [`src/tree.ts`](src/tree.ts).

- **`meta`** and **`form`** are lists of pairs, in the order of the file: `[["title", "Third quarter"]]`. A key of `meta` can repeat.
- **`body`** and **`comments`** are lists of blocks. Every block has a `type` and the `line` of the file on which it starts.
- **`assets`** are the embedded files, each with its `id`, `mediaType` and `encoding`.
- **`hasStyle`**, **`hasLayout`** and **`hasSignature`** say whether the file has those sections.

A heading, a paragraph and a cell of a table have `content`, a list of inlines. This is the paragraph of the example:

```json
{
  "type": "paragraph",
  "line": 7,
  "content": [
    { "type": "text", "text": "Revenue grew in " },
    { "type": "emph", "content": [{ "type": "text", "text": "every" }] },
    { "type": "text", "text": " region." }
  ]
}
```

`textOf` gives the text of such a list without its markup, as section 2.4 of the specification defines it. It is the text that a comment quotes from.

## What it does not check

- **The style section.** `style` is its text, and nothing in it is read.
- **Whether the layout section is the layout of the document.** Its form is checked. What it says can differ from the body, and only a program that lays the document out finds that. For what a document says, read `body`.
- **The signature section.** Version 0.1 reserves it and gives it no meaning.
- **What an embedded file holds.** That it decodes is checked, and not that an `image/png` is an image.
- **Where a link leads.** A target can have any scheme, `javascript:` too. A program that shows a document decides which it follows.

## Written from the specification

The first version of this reader was written from the specification alone, without a look at another program that reads PMD. That was a test of the text: where it leaves something open, two programs can read one file in two ways.

- **What the text left open** was marked in the source. A comment said what this reader does, and ended with "The specification does not say this yet." There were 94 such places. The specification now says what holds in nearly all of them, and a search for that sentence finds the few that are left.
- **Compared with the reference implementation**, [`pmd-rs`](https://github.com/portable-markdown/pmd-rs) at commit [`5dc8798`](https://github.com/portable-markdown/pmd-rs/commit/5dc8798), now that both follow that text. The two find the same files valid, and read the same in them: every sample, every example of the CommonMark Spec, the 12 that GitHub Flavored Markdown adds for tables, struck text and task lists, and some 44,000 Markdown files that were not made for this: 21,000 that belong to projects, such as READMEs and documentation, and 23,000 that programs made out of PDFs. Among 295,000 texts that were made to be difficult, they differ on one. Two names in it are the same only since Unicode 18, and the specification does not say which version counts. For a file that is not valid, the two can give other errors, or another number of them.
- **Its errors are in more detail** than those of `pmd-rs`. An error in a paragraph has the line of the link or the directive that is wrong, not that of the paragraph. After an error in the sections or the blocks this reader goes on, where `pmd-rs` stops.

## Working on it

`spec/` holds the specification and its samples, as a submodule. The tests read them, and `git submodule update --init` puts them there. `bun run check` looks at the format of the code, at its types and at its tests, and `bun run build` writes JavaScript and types to `dist/`. The programs in `tools/` write the tables in `src/data/` from the data of Unicode 16.0.0 and of the HTML Standard.
