import { describe, expect, test } from "bun:test";
import {
  blocksOf,
  bullets,
  emph,
  html,
  htmlBlock,
  inlinesOf,
  paragraph,
  problemsOf,
  quote,
  soft,
} from "./trees.ts";

// HTML, by sections 3.1, 3.3 and 3.6. It is read where CommonMark reads it,
// and is an error everywhere.

describe("a block of HTML", () => {
  test("starts with a tag, a comment, an instruction, a declaration or a CDATA section", () => {
    for (const line of [
      ...["<div>", "</div>", "<table", "<hr/>", "<DIV a", "<div\ta", "</p "],
      ...["<!-- a", "<?a", "<!A", "<![CDATA[a", "<pre", "<script a"],
    ]) {
      expect(blocksOf(line), line).toEqual([htmlBlock(1, line)]);
      expect(problemsOf(line), line).toEqual(["1 raw-html"]);
    }
  });

  test("starts with no other `<`", () => {
    for (const line of [
      ...["< div>", "<1>", "<!1>", "<!>", "<", "\\<div>"],
      ...["<div:a b", "<divs a", "<div/ a", "<pre/ a"],
    ]) {
      expect(blocksOf(line), line).toEqual([paragraph(1, line.replace("\\", ""))]);
      expect(problemsOf(line), line).toEqual([]);
    }
  });

  test("is its lines as they are written, with their spaces and their tabs", () => {
    expect(blocksOf("  <div>", "\t*a* &amp; ", "   <b>")).toEqual([
      htmlBlock(1, "  <div>\n\t*a* &amp; \n   <b>"),
    ]);
  });

  test("that starts with a tag ends before a blank line", () => {
    expect(blocksOf("<div>", "a", "</div>", "", "b")).toEqual([
      htmlBlock(1, "<div>\na\n</div>"),
      paragraph(5, "b"),
    ]);
  });

  test("ends with the line that holds the end of a comment and of its like", () => {
    for (const [start, end] of [
      ["<!-- a", "b --> c"],
      ["<?a", "b ?> c"],
      ["<!A", "b > c"],
      ["<![CDATA[a", "b ]]> c"],
      ["<pre a", "b </pre> c"],
      ["<script>", "b </SCRIPT> c"],
      ["<style>", "b </pre> c"],
      ["<textarea>", "b </textarea> c"],
    ] as const) {
      expect(blocksOf(start, "", end, "d"), start).toEqual([
        htmlBlock(1, `${start}\n\n${end}`),
        paragraph(4, "d"),
      ]);
    }
  });

  test("does not end with the mark of a quote that it is in", () => {
    expect(blocksOf("> <!A", "> b", "> c > d", "> e")).toEqual([
      quote(1, htmlBlock(1, "<!A\nb\nc > d"), paragraph(4, "e")),
    ]);
  });

  test("may end on the line that it starts on", () => {
    expect(blocksOf("<!-- a -->", "b")).toEqual([htmlBlock(1, "<!-- a -->"), paragraph(2, "b")]);
  });

  test("with a tag that CommonMark does not name has the tag alone on its first line", () => {
    expect(blocksOf('<span class="a">  ', "b")).toEqual([htmlBlock(1, '<span class="a">  \nb')]);
    expect(blocksOf("<span> a")).toEqual([paragraph(1, html("<span>"), " a")]);
  });

  test("may start with a tag of the four whose content is text if it closes, not if it opens", () => {
    for (const name of ["pre", "script", "style", "textarea"]) {
      expect(blocksOf(`</${name}>`, "a"), name).toEqual([htmlBlock(1, `</${name}>\na`)]);
      expect(blocksOf(`<${name}/>`), name).toEqual([paragraph(1, html(`<${name}/>`))]);
    }
  });

  test("ends a paragraph, but not with a tag that CommonMark does not name", () => {
    expect(blocksOf("a", "<div>")).toEqual([paragraph(1, "a"), htmlBlock(2, "<div>")]);
    expect(blocksOf("a", "<!-- b -->")).toEqual([paragraph(1, "a"), htmlBlock(2, "<!-- b -->")]);
    expect(blocksOf("a", "<span>")).toEqual([paragraph(1, "a", soft, html("<span>"))]);
  });

  test("that goes on to the end of what holds it does not hold the last blank lines", () => {
    expect(blocksOf("<!-- a", "", "b", "", " ")).toEqual([htmlBlock(1, "<!-- a\n\nb")]);
    expect(blocksOf("> <!-- a", "> ", "> ", "b")).toEqual([
      quote(1, htmlBlock(1, "<!-- a")),
      paragraph(4, "b"),
    ]);
    expect(blocksOf("- <!-- a", "", "b")).toEqual([
      bullets(1, [htmlBlock(1, "<!-- a")]),
      paragraph(3, "b"),
    ]);
  });
});

describe("HTML in a line", () => {
  test("is a tag, a comment, an instruction, a declaration or a CDATA section", () => {
    for (const written of [
      "<b>",
      "</b >",
      "<b/>",
      '<b c="" d>',
      "<b c d=e f='g>' h=\"i>\">",
      "<b-1 _c:d.e-f=1 />",
      "<!-- b -- c -->",
      "<!-->",
      "<!--->",
      "<?b > ?>",
      "<!B c>",
      "<![CDATA[ > ]] ]]>",
    ]) {
      expect(inlinesOf(`a ${written} c`), written).toEqual([
        { type: "text", text: "a " },
        html(written),
        { type: "text", text: " c" },
      ]);
      expect(problemsOf(`a ${written} c`), written).toEqual(["1 raw-html"]);
    }
  });

  test("is nothing that CommonMark does not find", () => {
    for (const text of [
      "a < b > c",
      "a <1>",
      "a </b c>",
      'a <b "c">',
      "a <b c=>",
      'a <b c="d"e>',
      "a <b_c>",
      "a <b 1>",
      "a </>",
      "a <?> b",
      "a <!-- b",
      "a <? b",
      "a <!1>",
    ]) {
      expect(inlinesOf(text), text).toEqual([{ type: "text", text }]);
      expect(problemsOf(text), text).toEqual([]);
    }
  });

  test("may go over several lines", () => {
    expect(inlinesOf("a <b", "  c='d", "e'> f")).toEqual([
      { type: "text", text: "a " },
      html("<b\nc='d\ne'>"),
      { type: "text", text: " f" },
    ]);
  });

  test("is an error on the line where it starts", () => {
    expect(problemsOf("a", "b <c", "d> <e>", "", "| <f> |", "|---|", "| <g> |")).toEqual([
      "2 raw-html",
      "3 raw-html",
      "5 raw-html",
      "7 raw-html",
    ]);
  });

  test("is not read, so that a mark in it is none", () => {
    expect(inlinesOf('*a <b title="*">')).toEqual([
      { type: "text", text: "*a " },
      html('<b title="*">'),
    ]);
    expect(inlinesOf("*a <!-- * --> b*")).toEqual([emph("a ", html("<!-- * -->"), " b")]);
  });

  test("is text after a backslash", () => {
    expect(inlinesOf("\\<b>")).toEqual([{ type: "text", text: "<b>" }]);
  });
});
