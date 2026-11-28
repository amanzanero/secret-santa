import { describe, expect, it } from "vitest";
import { drawNames, type DrawPerson, type Exclusion, type Pair } from "./draw";

const people = (...names: string[]): DrawPerson[] => names.map((name) => ({ id: name, name }));

function couples(list: DrawPerson[], ...pairs: [string, string][]) {
  for (const [a, b] of pairs) {
    list.find((p) => p.id === a)!.spouseId = b;
    list.find((p) => p.id === b)!.spouseId = a;
  }
  return list;
}

function expectValid(list: DrawPerson[], exclusions: Exclusion[], pairs: Pair[]) {
  const ids = list.map((p) => p.id).sort();
  expect(pairs.map((p) => p.giverId).sort()).toEqual(ids);
  expect(pairs.map((p) => p.receiverId).sort()).toEqual(ids);
  for (const { giverId, receiverId } of pairs) {
    expect(receiverId).not.toBe(giverId);
    expect(list.find((p) => p.id === giverId)!.spouseId).not.toBe(receiverId);
    expect(list.find((p) => p.id === receiverId)!.spouseId).not.toBe(giverId);
    expect(exclusions).not.toContainEqual({ giverId, receiverId });
  }
}

function run(list: DrawPerson[], exclusions: Exclusion[] = [], times = 2000) {
  const seen: Pair[][] = [];
  for (let i = 0; i < times; i++) {
    const result = drawNames(list, exclusions);
    if (!result.ok) throw new Error(result.error);
    expectValid(list, exclusions, result.pairs);
    seen.push(result.pairs);
  }
  return seen;
}

const drew = (runs: Pair[][], g: string, r: string) => runs.some((p) => p.some((x) => x.giverId === g && x.receiverId === r));

describe("drawNames", () => {
  it("never lets anyone draw themselves", () => {
    run(people("a", "b", "c", "d"));
  });

  it("blocks spouses in both directions", () => {
    const list = couples(people("a", "b", "c", "d"), ["a", "b"]);
    const runs = run(list);
    expect(drew(runs, "a", "b")).toBe(false);
    expect(drew(runs, "b", "a")).toBe(false);
  });

  it("blocks both directions even if only one side records the spouse", () => {
    const list = people("a", "b", "c", "d");
    list[0].spouseId = "b";
    const runs = run(list);
    expect(drew(runs, "a", "b")).toBe(false);
    expect(drew(runs, "b", "a")).toBe(false);
  });

  it("treats manual exclusions as one way", () => {
    const runs = run(people("a", "b", "c", "d"), [{ giverId: "a", receiverId: "b" }]);
    expect(drew(runs, "a", "b")).toBe(false);
    expect(drew(runs, "b", "a")).toBe(true);
  });

  it("returns an error and no result when impossible", () => {
    const result = drawNames(couples(people("a", "b"), ["a", "b"]), []);
    expect(result).toEqual({ ok: false, error: "a isn't allowed to draw anyone." });
    expect(result).not.toHaveProperty("pairs");
  });

  it("detects an impossible case where everyone has some option", () => {
    // a and b can only draw c.
    const exclusions = [
      ["a", "b"], ["a", "d"], ["b", "a"], ["b", "d"],
    ].map(([giverId, receiverId]) => ({ giverId, receiverId }));
    const result = drawNames(people("a", "b", "c", "d"), exclusions);
    expect(result.ok).toBe(false);
    expect(result).not.toHaveProperty("pairs");
  });

  it("needs at least two people", () => {
    expect(drawNames([], []).ok).toBe(false);
    expect(drawNames(people("a"), []).ok).toBe(false);
  });

  it("gives valid permutations over many random runs, not just one big cycle", () => {
    const list = couples(people("a", "b", "c", "d", "e", "f"), ["a", "b"], ["c", "d"]);
    const runs = run(list, [{ giverId: "e", receiverId: "f" }]);
    expect(new Set(runs.map((p) => JSON.stringify(p))).size).toBeGreaterThan(20);
    const isSingleCycle = (pairs: Pair[]) => {
      const next = new Map(pairs.map((p) => [p.giverId, p.receiverId]));
      let at = "a";
      let steps = 0;
      do {
        at = next.get(at)!;
        steps++;
      } while (at !== "a");
      return steps === pairs.length;
    };
    expect(runs.some((p) => !isSingleCycle(p))).toBe(true);
  });

  it("finds the only valid draw in a very tight group", () => {
    // A forced ring of 12: shuffling alone would almost never hit it.
    const list = people(..."abcdefghijkl");
    const exclusions = list.flatMap((g, i) =>
      list.filter((_, r) => r !== (i + 1) % list.length).map((r) => ({ giverId: g.id, receiverId: r.id })),
    );
    run(list, exclusions, 5);
  });
});
