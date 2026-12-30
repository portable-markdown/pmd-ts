/**
 * Which of the passages stand in the text. All of them are looked for in one
 * go, by the algorithm of Aho and Corasick, so that thousands of comments can
 * quote one long paragraph and take no longer than their quotes are long.
 */
export function passagesIn(text: string, passages: Iterable<string>): Set<string> {
  const { ends, follow, shorter } = automaton(passages);
  const reached = new Uint8Array(shorter.length);
  let state = 0;
  reached[state] = 1;
  for (let at = 0; at < text.length; at++) {
    state = follow(state, text.charCodeAt(at));
    reached[state] = 1;
  }
  // Where a passage is, there is each one that it ends with. A shorter one
  // has a lower number, so it is looked at later.
  for (let long = shorter.length - 1; long > 0; long--) {
    if (reached[long]) reached[shorter[long] ?? 0] = 1;
  }
  return new Set([...ends].flatMap(([passage, end]) => (reached[end] ? [passage] : [])));
}

/**
 * A state for every start of a passage: the longest one that the text read so
 * far ends with. State 0 is for the empty one, and a longer start has a higher
 * number than every shorter one.
 */
interface Automaton {
  /** The state of each whole passage. */
  ends: Map<string, number>;
  /** For each state, that of the longest shorter start that it ends with. */
  shorter: number[];
  /** The state after one more unit of UTF-16. */
  follow(state: number, unit: number): number;
}

function automaton(passages: Iterable<string>): Automaton {
  const steps = new Map<number, number>();
  const shorter = [0];
  const ends = new Map<string, number>();
  const stepOf = (state: number, unit: number) => state * 0x10000 + unit;

  const follow = (from: number, unit: number): number => {
    for (let state = from; ; state = shorter[state] ?? 0) {
      const next = steps.get(stepOf(state, unit));
      if (next !== undefined) return next;
      if (state === 0) return 0;
    }
  };

  // The passages grow side by side, so that all the shorter starts are there
  // when a longer one is added.
  let growing = [...new Set(passages)].map((passage) => ({ passage, state: 0 }));
  for (let length = 0; growing.length > 0; length++) {
    for (const each of growing) {
      if (each.passage.length === length) ends.set(each.passage, each.state);
    }
    growing = growing.filter(({ passage }) => passage.length > length);
    for (const each of growing) {
      const unit = each.passage.charCodeAt(length);
      const step = stepOf(each.state, unit);
      let next = steps.get(step);
      if (next === undefined) {
        next = shorter.length;
        shorter.push(follow(shorter[each.state] ?? 0, unit));
        steps.set(step, next);
      }
      each.state = next;
    }
  }
  return { ends, shorter, follow };
}
