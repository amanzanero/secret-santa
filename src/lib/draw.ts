/** The draw, as a pure function: no database, no clock, randomness passed in. */

export type DrawPerson = { id: string; name: string; spouseId?: string | null };
export type Exclusion = { giverId: string; receiverId: string };
export type Pair = { giverId: string; receiverId: string };
export type DrawResult = { ok: true; pairs: Pair[] } | { ok: false; error: string };

/** Returns an integer from 0 to n - 1. */
export type RandomInt = (n: number) => number;

const mathRandomInt: RandomInt = (n) => Math.floor(Math.random() * n);

function shuffle<T>(list: readonly T[], randomInt: RandomInt): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function allowedReceivers(people: DrawPerson[], exclusions: Exclusion[]) {
  const blocked = new Set(exclusions.map((e) => `${e.giverId}>${e.receiverId}`));
  for (const p of people) {
    // Spouses are blocked both ways, even if only one side records the link.
    if (p.spouseId) blocked.add(`${p.id}>${p.spouseId}`).add(`${p.spouseId}>${p.id}`);
  }
  return people.map((giver) =>
    people.flatMap((receiver, r) => (receiver.id !== giver.id && !blocked.has(`${giver.id}>${receiver.id}`) ? [r] : [])),
  );
}

/** Bipartite matching (augmenting paths). Finds a full assignment whenever one exists. */
function match(options: number[][], randomInt: RandomInt): number[] | null {
  const giverOf: number[] = Array(options.length).fill(-1);
  const place = (g: number, seen: Set<number>): boolean => {
    for (const r of shuffle(options[g], randomInt)) {
      if (seen.has(r)) continue;
      seen.add(r);
      if (giverOf[r] === -1 || place(giverOf[r], seen)) {
        giverOf[r] = g;
        return true;
      }
    }
    return false;
  };
  for (const g of shuffle([...options.keys()], randomInt)) {
    if (!place(g, new Set())) return null;
  }
  const receiverOf: number[] = Array(options.length);
  giverOf.forEach((g, r) => (receiverOf[g] = r));
  return receiverOf;
}

/** Explains a failure using only the rules, never a partial result. */
function whyImpossible(people: DrawPerson[], options: number[][]) {
  const stuck = people.find((_, g) => options[g].length === 0);
  if (stuck) return `${stuck.name} isn't allowed to draw anyone.`;
  const unpicked = people.find((_, r) => !options.some((o) => o.includes(r)));
  if (unpicked) return `Nobody is allowed to draw ${unpicked.name}.`;
  return "The spouse and exclusion rules leave no way for everyone to get a different person.";
}

export function drawNames(people: DrawPerson[], exclusions: Exclusion[], randomInt: RandomInt = mathRandomInt): DrawResult {
  if (people.length < 2) return { ok: false, error: "Add at least two people before drawing." };
  const options = allowedReceivers(people, exclusions);
  const fallback = match(options, randomInt);
  if (!fallback) return { ok: false, error: whyImpossible(people, options) };

  // Shuffle until the rules hold: every valid draw is then equally likely.
  // Very tight rules can make that miss, so the matching above is the backstop.
  const allowed = options.map((o) => new Set(o));
  const indexes = [...people.keys()];
  let chosen = fallback;
  for (let attempt = 0; attempt < 1000; attempt++) {
    const candidate = shuffle(indexes, randomInt);
    if (candidate.every((r, g) => allowed[g].has(r))) {
      chosen = candidate;
      break;
    }
  }
  return { ok: true, pairs: chosen.map((r, g) => ({ giverId: people[g].id, receiverId: people[r].id })) };
}
