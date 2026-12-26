import { randomInt } from "node:crypto";
import { CODE_ALPHABET, CODE_LENGTH } from "@dropzone/shared";

const inUse = new Set<string>();

export function claimCode(): string {
  for (;;) {
    let c = "";
    for (let i = 0; i < CODE_LENGTH; i++) c += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    if (!inUse.has(c)) { inUse.add(c); return c; }
  }
}
export const releaseCode = (c: string) => void inUse.delete(c);
