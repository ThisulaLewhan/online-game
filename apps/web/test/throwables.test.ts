import { describe, expect, it } from "vitest";
import type { InvMsg } from "@dropzone/shared";
import { nextHeld, throwables, type Held } from "../lib/throwables";

const inv = (frags: number, smokes: number, flares: number, stones = 0) => ({ frags, smokes, flares, stones }) as InvMsg;
const round = (list: { k: Held }[], last: Held) => { const out: (Held | null)[] = []; let held: Held | null = null, turn = 0; do { held = nextHeld(list, held, last, turn); turn++; out.push(held); } while (held && out.length < 9); return out; };

describe("the slot for throwables", () => {
  it("lists only what can be used now", () => {
    const names = (l: { k: Held }[]) => l.map((o) => o.k);
    expect(names(throwables(null, false))).toEqual([]);
    expect(names(throwables(inv(0, 0, 0), false))).toEqual([]);
    expect(names(throwables(inv(2, 0, 1, 3), false))).toEqual(["frag", "stone", "flare"]);
    expect(names(throwables(inv(2, 1, 1, 3), true))).toEqual(["frag", "smoke"]);
  });
  it("starts with the kind thrown last, shows each once, then gives the gun back", () => {
    const list = throwables(inv(1, 1, 1, 1), false);
    expect(round(list, "frag")).toEqual(["frag", "smoke", "stone", "flare", null]);
    expect(round(list, "stone")).toEqual(["stone", "flare", "frag", "smoke", null]);
    expect(round(throwables(inv(0, 1, 0), false), "frag")).toEqual(["smoke", null]);
    expect(round([], "frag")).toEqual([null]);
  });
});
