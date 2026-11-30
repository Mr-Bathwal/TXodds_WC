// =====================================================================================
// FILE: src/lib/utils.ts  -  SHARED UTILITIES: cn() (class merging), fnv1a() (hash), seededRandom()
// (repeatable randomness), shortAddress()
// =====================================================================================
// KEYWORDS: clsx (conditional classes), tailwind-merge (resolve conflicting Tailwind classes),
// FNV-1a hash, deterministic pseudo-random, wallet address shortening.
// clsx: builds a class string from strings/arrays/objects/falsy values.
import { clsx, type ClassValue } from "clsx";
// twMerge: when two Tailwind classes conflict (p-2 vs p-4) keeps the LAST one.
import { twMerge } from "tailwind-merge";

/** Tailwind-aware className combiner. */
// cn(...): the standard shadcn-style helper - clsx first (handle conditions), then twMerge (de-
// duplicate conflicts).
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Short, stable hash of a string (FNV-1a) — used for deterministic mock data. */
// fnv1a(str): 32-bit FNV-1a hash -> a number. Same string always gives the same number.
export function fnv1a(str: string): number {
  // 0x811c9dc5 = the FNV offset basis.
  let h = 0x811c9dc5;
  // Process each character.
  for (let i = 0; i < str.length; i++) {
    // XOR the character code into the hash...
    h ^= str.charCodeAt(i);
    // ...then multiply by the FNV prime 0x01000193 (Math.imul = 32-bit integer multiply, avoids
    // float overflow).
    h = Math.imul(h, 0x01000193);
  }
  // `>>> 0` converts to an unsigned 32-bit integer.
  return h >>> 0;
}

/** Seeded pseudo-random in [0,1) from a numeric seed. */
// seededRandom(seed): repeatable pseudo-random number in [0,1) from a seed. NOT cryptographic -
// used only for mock data.
export function seededRandom(seed: number): number {
  // Classic trick: sin(seed) * 10000, then keep only the fractional part.
  const x = Math.sin(seed) * 10000;
  // Fractional part = x - floor(x).
  return x - Math.floor(x);
}

// shortAddress: shorten long base58 strings (wallet address / signature) to 'AbCd…WxYz'.
export function shortAddress(address: string, chars = 4): string {
  // Short enough already -> return unchanged.
  if (address.length <= chars * 2 + 3) return address;
  // First N chars + ellipsis + last N chars.
  return `${address.slice(0, chars)}…${address.slice(-chars)}`;
}
