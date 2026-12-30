import type { Block, Cell, Inline, List, Row, Table } from "../../src/tree.ts";

// Writes a tree as the HTML that the specifications of CommonMark and of
// GitHub Flavored Markdown give for their examples. The tree does not say
// whether a list is loose, so a paragraph of a list item has no `<p>` here,
// and `withoutLooseness` takes it out of the HTML of an example.

/** Marks where one paragraph of a list item ends and the next one starts. */
const nextParagraph = "<!-- next paragraph -->";

export function toHtml(blocks: readonly Block[]): string {
  return blocks.map((block) => `${blockToHtml(block)}\n`).join("");
}

function blockToHtml(block: Block): string {
  switch (block.type) {
    case "heading":
      return `<h${block.level}>${inlinesToHtml(block.content)}</h${block.level}>`;
    case "paragraph":
      return `<p>${inlinesToHtml(block.content)}</p>`;
    case "code": {
      const language = block.info.split(/[ \t]/)[0] ?? "";
      const attribute = language === "" ? "" : ` class="language-${escape(language)}"`;
      const text = block.text === "" ? "" : `${escape(block.text)}\n`;
      return `<pre><code${attribute}>${text}</code></pre>`;
    }
    case "quote":
      return `<blockquote>\n${toHtml(block.children)}</blockquote>`;
    case "list":
      return listToHtml(block);
    case "table":
      return tableToHtml(block);
    case "rule":
      return "<hr />";
    case "directive":
      return `<div class="${block.name}">\n${toHtml(block.children)}</div>`;
    case "html":
      return block.text;
  }
}

function listToHtml(list: List): string {
  const tag = list.ordered ? "ol" : "ul";
  const start = list.ordered && list.start !== 1 ? ` start="${list.start}"` : "";
  const items = list.items.map((blocks, index) => {
    const isTicked = list.ticked?.[index];
    const checked = isTicked === true ? 'checked="" ' : "";
    const box =
      typeof isTicked === "boolean" ? `<input ${checked}disabled="" type="checkbox"> ` : "";
    return `<li>${box}${itemToHtml(blocks)}</li>\n`;
  });
  return `<${tag}${start}>\n${items.join("")}</${tag}>`;
}

function itemToHtml(blocks: readonly Block[]): string {
  let html = "";
  for (const [index, block] of blocks.entries()) {
    const isParagraph = block.type === "paragraph";
    const isAfterParagraph = blocks[index - 1]?.type === "paragraph";
    if (index > 0) html += isParagraph && isAfterParagraph ? nextParagraph : "\n";
    html += isParagraph ? inlinesToHtml(block.content) : blockToHtml(block);
  }
  return html;
}

function tableToHtml(table: Table): string {
  const head = `<thead>\n${table.head.map((row) => rowToHtml(row, "th", table)).join("")}</thead>\n`;
  const rows = table.rows.map((row) => rowToHtml(row, "td", table)).join("");
  const body = rows === "" ? "" : `<tbody>\n${rows}</tbody>\n`;
  return `<table>\n${head}${body}</table>`;
}

function rowToHtml(row: Row, tag: string, table: Table): string {
  const cells = row.cells.map((cell, column) => {
    const align = table.align[column] ?? "none";
    const attribute = align === "none" ? "" : ` align="${align}"`;
    return `<${tag}${attribute}>${cellToHtml(cell)}</${tag}>\n`;
  });
  return `<tr>\n${cells.join("")}</tr>\n`;
}

function cellToHtml(cell: Cell): string {
  return Array.isArray(cell) ? inlinesToHtml(cell) : "";
}

function inlinesToHtml(content: readonly Inline[]): string {
  return content.map(inlineToHtml).join("");
}

function inlineToHtml(inline: Inline): string {
  switch (inline.type) {
    case "text":
      return escape(inline.text);
    case "emph":
      return `<em>${inlinesToHtml(inline.content)}</em>`;
    case "strong":
      return `<strong>${inlinesToHtml(inline.content)}</strong>`;
    case "strike":
      return `<del>${inlinesToHtml(inline.content)}</del>`;
    case "code":
      return `<code>${escape(inline.text)}</code>`;
    case "link": {
      const title = titleToHtml(inline.title);
      return `<a href="${escape(encode(inline.target))}"${title}>${inlinesToHtml(inline.content)}</a>`;
    }
    case "image": {
      const title = titleToHtml(inline.title);
      return `<img src="${escape(encode(inline.target))}" alt="${escape(inline.alt)}"${title} />`;
    }
    case "directive":
      return `<span class="${inline.name}">${inlinesToHtml(inline.content)}</span>`;
    case "softbreak":
      return "\n";
    case "hardbreak":
      return "<br />\n";
    case "html":
      return inline.text;
  }
}

function titleToHtml(title: string | undefined): string {
  return title === undefined ? "" : ` title="${escape(title)}"`;
}

function escape(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/** Writes the characters of a target with percent signs that a URL can not hold. */
function encode(target: string): string {
  return target.replace(/%[0-9a-fA-F]{2}|[^A-Za-z0-9\-._~:/?#@!$&'()*+,;=]/gu, (found) =>
    found.length === 3 && found.startsWith("%") ? found : encodeURIComponent(found),
  );
}

/**
 * The HTML without what only says whether a list is loose: the `<p>` around a
 * paragraph of a list item, and the line ends that come with it. HTML with no
 * list stays as it is.
 */
export function withoutLooseness(html: string): string {
  const open: string[] = [];
  const marked = html.replace(
    /<(\/?)(p|li|ul|ol|blockquote)(?: start="\d+")?>/g,
    (tag: string, slash: string, name: string) => {
      if (name === "p") return open.at(-1) === "li" ? "\u{1}" : tag;
      if (slash === "/") open.pop();
      else open.push(name);
      return tag;
    },
  );
  return marked
    .replaceAll("\u{1}\n\u{1}", nextParagraph)
    .replace(/\n?\u{1}\n?/gu, "\n")
    .replace(/<li>\n/g, "<li>")
    .replace(/\n<\/li>/g, "</li>");
}
