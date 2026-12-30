/** An error in a file: the document is not valid. */
export interface Problem {
  /** The line of the file, from 1. */
  line: number;
  code: Code;
  /** A sentence for the author of the file. */
  message: string;
}

/** Takes the errors that a part of the reader finds. */
export type Report = (line: number, code: Code, message: string) => void;

/** The kinds of error, by the names that the specification gives them. */
export type Code =
  | "bad-asset"
  | "bad-attribute"
  | "bad-base64"
  | "bad-cell"
  | "bad-column"
  | "bad-comment"
  | "bad-directive"
  | "bad-end"
  | "bad-field"
  | "bad-form"
  | "bad-formula"
  | "bad-header"
  | "bad-layout"
  | "bad-marker"
  | "bad-meta"
  | "bad-table"
  | "carriage-return"
  | "duplicate-asset"
  | "duplicate-definition"
  | "duplicate-id"
  | "external-image"
  | "hidden-text"
  | "missing-end"
  | "raw-html"
  | "relative-link"
  | "section-order"
  | "too-deep"
  | "trailing-data"
  | "unclosed-directive"
  | "unclosed-fence"
  | "unknown-asset"
  | "unknown-id"
  | "unknown-section"
  | "unsupported-layout"
  | "unsupported-version"
  | "unused-definition"
  | "wrong-value";
