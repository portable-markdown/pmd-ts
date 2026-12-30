// Written by tools/invisible.ts. It is not changed by hand.
//
// From the data of Unicode 16.0.0, © 2024 Unicode, Inc.
// For its terms of use see https://www.unicode.org/terms_of_use.html

/**
 * The invisible characters (section 4 of the specification, Hidden text): those
 * with the property Default_Ignorable_Code_Point and without the property
 * Bidi_Control. Each pair is the first and the last character of a range.
 */
export const invisible: readonly (readonly [first: number, last: number])[] = [
  [0xad, 0xad],
  [0x34f, 0x34f],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180b, 0x180f],
  [0x200b, 0x200d],
  [0x2060, 0x2065],
  [0x206a, 0x206f],
  [0x3164, 0x3164],
  [0xfe00, 0xfe0f],
  [0xfeff, 0xfeff],
  [0xffa0, 0xffa0],
  [0xfff0, 0xfff8],
  [0x1bca0, 0x1bca3],
  [0x1d173, 0x1d17a],
  [0xe0000, 0xe0fff],
];
