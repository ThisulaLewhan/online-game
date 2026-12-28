import { expect, it } from "vitest";
import { MATE_COLORS, mateColor, mateNumber } from "../lib/mates";

const p = (id: string, slot: number, team: number, inMatch = true) => ({ id, slot, team, inMatch });
it("numbers every team from 1, the same for whoever asks and in whatever order they come", () => {
  const all = [p("d", 7, 0), p("a", 0, 0), p("x", 1, 1), p("b", 3, 0), p("y", 2, 1)];
  for (const list of [all, [...all].reverse()]) expect(["a", "b", "d", "x", "y"].map((id) => mateNumber(list, id))).toEqual([1, 2, 3, 1, 2]);
  expect(mateNumber(all, "nobody")).toBe(0); expect(mateNumber([p("a", 0, 0, false), p("b", 1, 0)], "b")).toBe(1);
});
it("has a colour of its own for ten team mates", () => {
  expect(new Set(MATE_COLORS).size).toBe(10); expect(mateColor(1)).toBe(MATE_COLORS[0]); expect(mateColor(10)).toBe(MATE_COLORS[9]); expect(mateColor(0)).toBe(MATE_COLORS[0]);
});
