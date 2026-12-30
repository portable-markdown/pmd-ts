import { describe, expect, test } from "bun:test";
import { read } from "../../src/index.ts";
import { errorsIn, fileWith, messagesIn } from "./files.ts";

const BODY = `Name: :field{name=full-name}

:check{name=terms} I accept the terms.

Size: :choice{name=size value=s} small :choice{name=size value=l} large
`;

/** The errors in the form section of a file with the fields above. Its first entry is on line 1. */
function errorsInForm(entries: string): string[] {
  const source = fileWith({ body: BODY, after: `%PMD:form\n${entries}` });
  return read(source).problems.map(({ line, code }) => `${line - 9} ${code}`);
}

describe("form fields (sections 3.4 and 4)", () => {
  test("a field, a check and the choices of a group have a name each", () => {
    expect(errorsIn(fileWith({ body: BODY }))).toEqual([]);
  });

  test("a field is found wherever text can be", () => {
    const body = `# :field{name=a}

- > *:check{name=b}* [:field{name=c}](#x) :span[:field{name=d}]{#x}

| A |
|--|
| :field{name=e} |

::: note
:choice{name=f value=1}
:::
`;
    const after = "%PMD:form\na: 1\nb: no\nc: 1\nd: 1\ne: 1\nf: 1\n";
    expect(errorsIn(fileWith({ body, after }))).toEqual([]);
  });

  test.each([
    ":field{}",
    ":field{.wide}",
    ":field{name=Full}",
    ":field{name=1a}",
    ':field{name="full name"}',
    ':field{name=""}',
    ":field[text]{name=a}",
    ":check[x]{name=a}",
    ":choice{name=a}",
    ":choice{value=a}",
    ':choice{name=a value=""}',
    ":choice[text]{name=a value=b}",
  ])("%s is not a form field as one is written", (field) => {
    expect(errorsIn(fileWith({ body: `${field}\n` }))).toEqual(["4 bad-field"]);
  });

  test("brackets with nothing in them are no content", () => {
    const body = ":field[]{name=a} :check[]{name=b} :choice[]{name=c value=1}\n";
    expect(errorsIn(fileWith({ body }))).toEqual([]);
    expect(errorsIn(fileWith({ body: ":field[ ]{name=a}\n" }))).toEqual(["4 bad-field"]);
  });

  test("each mistake of one field is an error", () => {
    expect(errorsIn(fileWith({ body: ":choice[x]{name=A}\n" }))).toEqual([
      "4 bad-field",
      "4 bad-field",
      "4 bad-field",
    ]);
  });

  test.each([
    ":field{name=a} :field{name=a}",
    ":check{name=a} :check{name=a}",
    ":field{name=a} :check{name=a}",
    ":choice{name=a value=b} :field{name=a}",
    ":check{name=a} :choice{name=a value=b}",
  ])("only choices share a name: %s", (fields) => {
    expect(errorsIn(fileWith({ body: `${fields}\n` }))).toEqual(["4 bad-field"]);
  });

  test("the values of a group of choices all differ, and two groups can have the same", () => {
    const [one, two] = [":choice{name=a value=1}", ":choice{name=b value=1}"];
    expect(errorsIn(fileWith({ body: `${one} ${two}\n` }))).toEqual([]);
    expect(errorsIn(fileWith({ body: `${one}\n\n${two}\n\n${one}\n` }))).toEqual(["8 bad-field"]);
  });

  test("a value with a space at its start is no error, though no entry can name it", () => {
    const body = ':choice{name=a value=" b"}\n';
    expect(errorsIn(fileWith({ body }))).toEqual([]);
    expect(errorsIn(fileWith({ body, after: "%PMD:form\na: b\n" }))).toEqual(["6 bad-form"]);
  });

  test("a block directive with the name of a field has no meaning", () => {
    expect(errorsIn(fileWith({ body: ":: field\n\n::: check\ntext\n:::\n" }))).toEqual([]);
  });

  test("the box of a list item is no form field", () => {
    const body = "- [x] done\n";
    expect(errorsIn(fileWith({ body, after: "%PMD:form\ndone: yes\n" }))).toEqual(["6 bad-form"]);
  });
});

describe("the form section (section 2.3)", () => {
  test("it holds what was filled in, in the order of its lines", () => {
    const form = "full-name: Ada Lovelace\nterms: yes\nsize: l\n";
    expect(errorsInForm(form)).toEqual([]);
    const source = fileWith({ body: BODY, after: `%PMD:form\n${form}` });
    expect(read(source).document?.form).toEqual([
      ["full-name", "Ada Lovelace"],
      ["terms", "yes"],
      ["size", "l"],
    ]);
  });

  test("a field with no entry is empty", () => {
    expect(errorsInForm("")).toEqual([]);
    expect(errorsInForm("size: s\n")).toEqual([]);
  });

  test("an entry is written as a meta entry is", () => {
    expect(errorsInForm("full-name\n")).toEqual(["1 bad-form"]);
    expect(errorsInForm("full-name:\nterms: no\n")).toEqual(["1 bad-form"]);
    expect(errorsInForm("terms: no\n\nsize: s\n")).toEqual(["2 bad-form"]);
    expect(errorsInForm("Terms: no\n")).toEqual(["1 bad-form"]);
  });

  test("an entry names a field of the body, and a name has one entry", () => {
    expect(errorsInForm("terms: yes\nnewsletter: yes\n")).toEqual(["2 bad-form"]);
    expect(errorsInForm("terms: yes\nsize: s\nterms: yes\n")).toEqual(["3 bad-form"]);
  });

  test("an entry has one error at most", () => {
    expect(errorsInForm("terms: yes\nterms: maybe\n")).toEqual(["2 bad-form"]);
    expect(errorsInForm("mail: x\nmail: x\n")).toEqual(["1 bad-form", "2 bad-form"]);
  });

  test("it has none for its value if the body does not say what the values are", () => {
    const errors = (body: string) =>
      errorsIn(fileWith({ body: `${body}\n`, after: "%PMD:form\na: x\n" }));
    expect(errors(":choice{name=a} :choice{name=a value=y}")).toEqual(["4 bad-field"]);
    expect(errors(":choice{name=a value=y} :choice{name=a}")).toEqual(["4 bad-field"]);
    expect(errors(":check{name=a} :field{name=a}")).toEqual(["4 bad-field"]);
    expect(errors(":check{name=a} :check{name=a}")).toEqual(["4 bad-field", "6 bad-form"]);
  });

  test.each(["Yes", "true", "x", "yes no"])("the value of a check is not %s", (value) => {
    expect(errorsInForm(`terms: ${value}\n`)).toEqual(["1 bad-form"]);
  });

  test("the value of a group of choices is the value of one of them", () => {
    expect(errorsInForm("size: m\n")).toEqual(["1 bad-form"]);
    expect(errorsInForm("size: large\n")).toEqual(["1 bad-form"]);
  });

  test("the message says which value is wrong", () => {
    const after = "%PMD:form\nterms: maybe\nsize: m\nmail: x\n";
    expect(messagesIn(fileWith({ body: BODY, after }))).toEqual([
      "The value of the check `terms` is `yes` or `no`, and not `maybe`.",
      "No choice with the name `size` has the value `m`.",
      "The body has no field with the name `mail`.",
    ]);
  });
});
