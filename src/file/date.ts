import { quoted } from "../quoted.ts";

const DAY = /^\d{4}-\d\d-\d\d$/;
const TIME = /^T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/;

/**
 * Whether a text is a date as the `date` meta key is written (section 2.1): a
 * day of the calendar such as `2026-10-05`, or such a day with a time and a
 * zone, as in `2026-10-05T14:30:00Z` or `2026-10-05T14:30:00+02:00`. A time is
 * written as in these two and in no other way: with its seconds and without a
 * fraction of one, up to 23:59:59, and a zone is up to 23:59 from UTC.
 * The specification does not say this yet.
 */
export function isDate(text: string): boolean {
  const day = text.slice(0, 10);
  const time = text.slice(10);
  return isDay(day) && (time === "" || TIME.test(time));
}

/**
 * The calendar is the Gregorian one for every year, also for those before it
 * was made, and it has a year 0000.
 * The specification does not say this yet.
 */
function isDay(text: string): boolean {
  if (!DAY.test(text)) return false;
  const month = Number(text.slice(5, 7));
  const day = Number(text.slice(8, 10));
  return day >= 1 && day <= daysIn(Number(text.slice(0, 4)), month);
}

/** How many days a month has. A month that the calendar does not have has none. */
function daysIn(year: number, month: number): number {
  const isLeapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return [31, isLeapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

/** What is wrong with a text that is no date. */
export function notADate(text: string): string {
  return DAY.test(text)
    ? `The calendar has no day ${quoted(text)}.`
    : `${quoted(text)} is no date, which is written as in \`2026-10-05\` or \`2026-10-05T14:30:00Z\`.`;
}
