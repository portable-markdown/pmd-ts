// The parts of Bun that the tests and the tools use, so that its types are
// no package to install.

declare module "bun:test" {
  type Run = () => void | Promise<void>;
  interface Test {
    (name: string, run: Run): void;
    each<T>(rows: readonly T[]): (name: string, run: (row: T) => void | Promise<void>) => void;
  }
  export const test: Test;
  export function describe(name: string, run: () => void): void;
  interface Matchers {
    not: Matchers;
    toBe(expected: unknown): void;
    toEqual(expected: unknown): void;
    toBeUndefined(): void;
    toBeLessThan(expected: number): void;
    toBeGreaterThan(expected: number): void;
    toContain(expected: unknown): void;
    toHaveLength(expected: number): void;
    toMatch(expected: RegExp | string): void;
    toThrow(expected?: RegExp | string): void;
  }
  export function expect(value: unknown, message?: string): Matchers;
}

declare const Bun: {
  file(path: string): {
    text(): Promise<string>;
    json(): Promise<unknown>;
    bytes(): Promise<Uint8Array>;
  };
  write(path: string, content: string | Uint8Array): Promise<number>;
  argv: string[];
};

interface ImportMeta {
  /** The folder of the file. */
  readonly dir: string;
}

declare const console: { log(...values: unknown[]): void; error(...values: unknown[]): void };
declare const performance: { now(): number };
declare class TextEncoder {
  encode(text: string): Uint8Array;
}
declare function btoa(bytes: string): string;

declare module "node:fs" {
  export function readdirSync(folder: string): string[];
  export function readFileSync(path: string, encoding: "utf8"): string;
}
