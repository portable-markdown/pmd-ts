import { quoted } from "./quoted.ts";
import {
  absolute,
  fraction,
  negative,
  product,
  quotient,
  roundedUnits,
  sum,
  type Fraction,
} from "./fraction.ts";

/** Section 5: the length of a formula in bytes, and how deep its brackets and minus signs nest. */
const MAXIMAL_LENGTH = 255;
const MAXIMAL_DEPTH = 32;

/** Section 3.5: the digits of a number that is written in a formula. */
const MAXIMAL_DIGITS = 18;

/** A formula that follows the grammar of section 3.5. */
export interface Formula {
  /** As it is written. */
  text: string;
  /** The cells it names, each once. Whether the table has them is not known here. */
  cells: CellName[];
  /** Whether it reads `above`, which only the formula of a row may do. */
  readsAbove: boolean;
  expression: Expression;
}

/** How a formula names a cell: `name`, or `name@row`. */
export interface CellName {
  name: string;
  row?: string;
}

type Expression =
  | { kind: "number"; value: Fraction }
  | { kind: "cell"; cell: CellName }
  | { kind: "above"; summary: Summary }
  | { kind: "negative" | "absolute"; of: Expression }
  | { kind: "rounded"; of: Expression; decimals: number }
  | { kind: "operation"; operator: Operator; left: Expression; right: Expression };

type Operator = "+" | "-" | "*" | "/";

/** The functions that take `above`. */
type Summary = "sum" | "count" | "min" | "max";

/** What a formula gives, or a part of one. */
export type Value =
  | Fraction
  /** It reads an empty cell, or it divides by zero. */
  | "none"
  /** A number in it is over the limits of section 3.5. */
  | "too-large"
  /** It reads a cell that is an error itself, so that nobody can say what it gives. */
  | "unknown";

/** What a formula reads when it is worked out for one cell of the table. */
export interface Surroundings {
  cell(name: CellName): Value;
  /** The numbers in the cells of `above` that are not empty. */
  above(): Above | "unknown";
}

/** Numbers of one column, each as a whole number of units of its last decimal. */
export interface Above {
  units: readonly bigint[];
  decimals: number;
}

/** Reads a formula by the grammar of section 3.5, or says why it cannot be read. */
export function readFormula(text: string): Formula | { problem: string } {
  // The parts of a formula are ASCII, so that a longer text is an error however it is counted.
  if (text.length > MAXIMAL_LENGTH) {
    return { problem: `A formula is at most ${MAXIMAL_LENGTH} bytes long.` };
  }
  if (!/[^ ]/.test(text)) return { problem: "The `is` holds no formula." };
  return new Reader(text).read();
}

/** What the formula gives for one cell. It is exact, and not rounded to the decimals of the cell. */
export function valueOf(formula: Formula, surroundings: Surroundings): Value {
  return workOut(formula.expression, surroundings);
}

/**
 * Reads a formula from left to right, with a method for each rule of the
 * grammar. A method that cannot go on notes the problem and gives nothing.
 */
class Reader {
  private readonly text: string;
  private position = 0;
  private depth = 0;
  private problem = "";
  private readonly cells = new Map<string, CellName>();
  private readsAbove = false;

  constructor(text: string) {
    this.text = text;
  }

  read(): Formula | { problem: string } {
    const expression = this.formula();
    if (expression !== undefined && this.isAtEnd()) {
      const { text, readsAbove } = this;
      return { text, readsAbove, expression, cells: [...this.cells.values()] };
    }
    if (expression !== undefined) this.expected("an operator or the end");
    return { problem: this.problem };
  }

  private formula(): Expression | undefined {
    return this.operations(["+", "-"], () => this.term());
  }

  private term(): Expression | undefined {
    return this.operations(["*", "/"], () => this.factor());
  }

  /**
   * Operands with operators between them, which are worked out from left to
   * right. That decides which values there are in the middle of a formula.
   * The specification does not say this yet.
   */
  private operations(
    operators: readonly Operator[],
    operand: () => Expression | undefined,
  ): Expression | undefined {
    let left = operand();
    while (left !== undefined) {
      const operator = operators.find((sign) => this.take(sign));
      if (operator === undefined) return left;
      const right = operand();
      left = right && { kind: "operation", operator, left, right };
    }
    return undefined;
  }

  private factor(): Expression | undefined {
    if (this.take("-")) {
      const of = this.nested(() => this.factor());
      return of && { kind: "negative", of };
    }
    if (this.take("(")) return this.untilBracket(() => this.formula());
    if (isDigit(this.next())) return this.number();
    const name = this.name();
    if (name === "") return this.expected("a number, a cell, a function or an opening bracket");
    return this.take("(") ? this.call(name) : this.cell(name);
  }

  private number(): Expression | undefined {
    const whole = this.digits();
    let decimals = "";
    if (this.next() === ".") {
      this.position += 1;
      decimals = this.digits();
      if (decimals === "") return this.expected("a digit");
    }
    if (whole.length + decimals.length > MAXIMAL_DIGITS) {
      return this.fail(`A number in a formula has at most ${MAXIMAL_DIGITS} digits.`);
    }
    // So few digits are always within the limits of a value.
    const numerator = BigInt(whole + decimals);
    const denominator = 10n ** BigInt(decimals.length);
    return { kind: "number", value: { numerator, denominator } };
  }

  private cell(name: string): Expression | undefined {
    const cell: CellName = { name };
    if (this.take("@")) {
      this.skipSpaces();
      cell.row = this.name();
      if (cell.row === "") return this.expected("the name of a row");
    }
    this.cells.set(writtenCell(cell), cell);
    return { kind: "cell", cell };
  }

  /** A function, from after its opening bracket. */
  private call(name: string): Expression | undefined {
    switch (name) {
      case "sum":
      case "count":
      case "min":
      case "max":
        return this.untilBracket(() => this.above(name));
      case "abs": {
        const of = this.untilBracket(() => this.formula());
        return of && { kind: "absolute", of };
      }
      case "round":
        return this.untilBracket(() => this.rounded());
      default:
        return this.fail(
          `A formula has the functions \`sum\`, \`count\`, \`min\`, \`max\`, \`abs\` and \`round\`, and no ${quoted(name)}.`,
        );
    }
  }

  private above(summary: Summary): Expression | undefined {
    this.skipSpaces();
    if (this.name() !== "above") {
      return this.fail(`\`${summary}\` takes \`above\` and nothing else: \`${summary}(above)\`.`);
    }
    this.readsAbove = true;
    return { kind: "above", summary };
  }

  private rounded(): Expression | undefined {
    const of = this.formula();
    if (of === undefined) return undefined;
    if (!this.take(",")) return this.expected("a comma with the number of decimals");
    this.skipSpaces();
    const decimals = this.digits();
    if (decimals.length !== 1) {
      return this.fail("`round` takes the number of decimals as one digit: `round(net, 2)`.");
    }
    return { kind: "rounded", of, decimals: Number(decimals) };
  }

  /** What stands between an opening bracket, which is read, and its closing bracket. */
  private untilBracket(read: () => Expression | undefined): Expression | undefined {
    const expression = this.nested(read);
    if (expression === undefined || this.take(")")) return expression;
    return this.expected("a closing bracket");
  }

  /**
   * What is in a bracket or after a minus sign, which nest only so deep
   * (section 5). They are counted together, and the brackets of a function are
   * brackets like any others.
   * The specification does not say this yet.
   */
  private nested(read: () => Expression | undefined): Expression | undefined {
    if (this.depth === MAXIMAL_DEPTH) {
      return this.fail(
        `The brackets and minus signs of a formula nest at most ${MAXIMAL_DEPTH} deep.`,
      );
    }
    this.depth += 1;
    const expression = read();
    this.depth -= 1;
    return expression;
  }

  /** Goes past the sign if it comes next, after any spaces. */
  private take(sign: string): boolean {
    this.skipSpaces();
    if (this.next() !== sign) return false;
    this.position += 1;
    return true;
  }

  /** The name that starts here. It is empty if none does. */
  private name(): string {
    return isSmallLetter(this.next()) ? this.run(isInName) : "";
  }

  private digits(): string {
    return this.run(isDigit);
  }

  /**
   * Goes past the spaces between two parts of the formula (section 3.5). They
   * may stand before the first part and after the last one too, and a tab is
   * no space.
   * The specification does not say this yet.
   */
  private skipSpaces(): void {
    this.run((character) => character === " ");
  }

  private run(belongs: (character: string) => boolean): string {
    const start = this.position;
    while (belongs(this.next())) this.position += 1;
    return this.text.slice(start, this.position);
  }

  private isAtEnd(): boolean {
    this.skipSpaces();
    return this.position === this.text.length;
  }

  /** The next character. It is empty at the end. */
  private next(): string {
    return this.text.charAt(this.position);
  }

  private expected(what: string): undefined {
    const found = this.isAtEnd()
      ? "ends"
      : `has ${quoted(this.text.slice(this.position))} from its character ${this.position + 1} on`;
    return this.fail(`The formula ${quoted(this.text)} ${found}, where ${what} has to be.`);
  }

  private fail(problem: string): undefined {
    this.problem = problem;
    return undefined;
  }
}

/** The name of a cell as a formula writes it. */
export function writtenCell(cell: CellName): string {
  return cell.row === undefined ? cell.name : `${cell.name}@${cell.row}`;
}

/** Whether the text is a name of a column or a row: `[a-z][a-z0-9_]*` (section 3.5). */
export function isName(text: string): boolean {
  if (!isSmallLetter(text.charAt(0))) return false;
  for (const character of text) if (!isInName(character)) return false;
  return true;
}

export function isDigit(character: string): boolean {
  return character >= "0" && character <= "9";
}

function isSmallLetter(character: string): boolean {
  return character >= "a" && character <= "z";
}

function isInName(character: string): boolean {
  return isSmallLetter(character) || isDigit(character) || character === "_";
}

function workOut(expression: Expression, surroundings: Surroundings): Value {
  switch (expression.kind) {
    case "number":
      return expression.value;
    case "cell":
      return surroundings.cell(expression.cell);
    case "above":
      return summaryOf(expression.summary, surroundings.above());
    case "negative": {
      const of = workOut(expression.of, surroundings);
      return typeof of === "string" ? of : negative(of);
    }
    case "absolute": {
      const of = workOut(expression.of, surroundings);
      return typeof of === "string" ? of : absolute(of);
    }
    case "rounded": {
      const of = workOut(expression.of, surroundings);
      return typeof of === "string" ? of : roundedTo(of, expression.decimals);
    }
    case "operation": {
      const left = workOut(expression.left, surroundings);
      const right = workOut(expression.right, surroundings);
      return operation(expression.operator, left, right);
    }
  }
}

/**
 * What two values give. Every part of a formula is worked out, so that it does
 * not matter which of the two comes first: a number too large is an error of
 * the formula, also if the other side has no value.
 * The specification does not say this yet.
 */
function operation(operator: Operator, left: Value, right: Value): Value {
  if (left === "too-large" || right === "too-large") return "too-large";
  if (left === "unknown" || right === "unknown") return "unknown";
  if (left === "none" || right === "none") return "none";
  switch (operator) {
    case "+":
      return sum(left, right);
    case "-":
      return sum(left, negative(right));
    case "*":
      return product(left, right);
    case "/":
      return right.numerator === 0n ? "none" : quotient(left, right);
  }
}

/**
 * What `round` gives. It is a value like any other and held to the limits of
 * one. Its digits are not counted, as they are for what a cell has to hold.
 * The specification does not say this yet.
 */
function roundedTo(value: Fraction, decimals: number): Value {
  return inUnits(roundedUnits(value, decimals), decimals);
}

/**
 * What a function gives for the cells of `above`. A sum is one value: what it
 * comes to on the way is none, so that the order of the rows does not matter.
 * The specification does not say this yet.
 */
function summaryOf(summary: Summary, above: Above | "unknown"): Value {
  if (above === "unknown") return above;
  const { units, decimals } = above;
  switch (summary) {
    case "sum":
      return inUnits(
        units.reduce((total, unit) => total + unit, 0n),
        decimals,
      );
    case "count":
      return inUnits(BigInt(units.length), 0);
    case "min":
      return units.length === 0 ? "none" : inUnits(least(units), decimals);
    case "max":
      return units.length === 0 ? "none" : inUnits(greatest(units), decimals);
  }
}

/** The number of so many units of its last decimal: 13 units with two decimals are 0.13. */
export function inUnits(units: bigint, decimals: number): Fraction | "too-large" {
  return fraction(units, 10n ** BigInt(decimals));
}

function least(units: readonly bigint[]): bigint {
  return units.reduce((a, b) => (b < a ? b : a));
}

function greatest(units: readonly bigint[]): bigint {
  return units.reduce((a, b) => (b > a ? b : a));
}
