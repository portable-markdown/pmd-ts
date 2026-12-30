/**
 * A number as a fraction, so that nothing is lost in the middle of a formula
 * (section 3.5 of the specification). The denominator is above zero. The two
 * need not be in lowest terms: `fraction` looks for those only when it has to
 * know them.
 */
export interface Fraction {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

/**
 * Section 3.5: in lowest terms, the numerator and the denominator of a value
 * are below this. A numerator below zero is held to it without its sign.
 * The specification does not say this yet.
 */
const LIMIT = 10n ** 18n;

/** The fraction, whose denominator is not zero, or that it is over the limit. */
export function fraction(numerator: bigint, denominator: bigint): Fraction | "too-large" {
  if (denominator < 0n) return fraction(-numerator, -denominator);
  if (isWithinLimit(numerator, denominator)) return { numerator, denominator };
  const divisor = greatestCommonDivisor(withoutSign(numerator), denominator);
  const lowest = { numerator: numerator / divisor, denominator: denominator / divisor };
  return isWithinLimit(lowest.numerator, lowest.denominator) ? lowest : "too-large";
}

export function sum(a: Fraction, b: Fraction): Fraction | "too-large" {
  if (a.denominator === b.denominator) return fraction(a.numerator + b.numerator, a.denominator);
  return fraction(
    a.numerator * b.denominator + b.numerator * a.denominator,
    a.denominator * b.denominator,
  );
}

export function product(a: Fraction, b: Fraction): Fraction | "too-large" {
  return fraction(a.numerator * b.numerator, a.denominator * b.denominator);
}

/** The one divided by the other, which is not zero. */
export function quotient(a: Fraction, b: Fraction): Fraction | "too-large" {
  return fraction(a.numerator * b.denominator, a.denominator * b.numerator);
}

export function negative(a: Fraction): Fraction {
  return { numerator: -a.numerator, denominator: a.denominator };
}

export function absolute(a: Fraction): Fraction {
  return { numerator: withoutSign(a.numerator), denominator: a.denominator };
}

/**
 * The number rounded to so many decimals, as a whole number of units of the
 * last of them: 0.125 with two decimals is 13. Half way between two numbers it
 * goes to the one further from zero (section 3.5, Rounding).
 */
export function roundedUnits(a: Fraction, decimals: number): bigint {
  const units = withoutSign(a.numerator) * 10n ** BigInt(decimals);
  const rounded = (2n * units + a.denominator) / (2n * a.denominator);
  return a.numerator < 0n ? -rounded : rounded;
}

function isWithinLimit(numerator: bigint, denominator: bigint): boolean {
  return withoutSign(numerator) < LIMIT && denominator < LIMIT;
}

function withoutSign(value: bigint): bigint {
  return value < 0n ? -value : value;
}

function greatestCommonDivisor(a: bigint, b: bigint): bigint {
  while (b !== 0n) [a, b] = [b, a % b];
  return a;
}
