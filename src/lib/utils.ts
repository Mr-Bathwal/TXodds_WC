// FILE: src/lib/utils.ts - SMALL SHARED HELPERS (className merging, a string hash, a seeded random,
// address shortening).
// clsx builds a className string from conditions; tailwind-merge resolves conflicting Tailwind
// classes (the LAST one wins).
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

// cn(): the standard Tailwind-aware class combiner: cn('px-2', cond && 'px-4') -> 'px-4'.
/** Tailwind-aware className combiner. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// fnv1a: the FNV-1a hash (fast, non-cryptographic) turning a string into a 32-bit number; used to
// seed deterministic mock data.
/** Short, stable hash of a string (FNV-1a) — used for deterministic mock data. */
export function fnv1a(str: string): number {
  // FNV offset basis constant.
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    // XOR in each character...
    h ^= str.charCodeAt(i);
    // ...then multiply by the FNV prime using 32-bit integer multiply (Math.imul).
    h = Math.imul(h, 0x01000193);
  }
  // `>>> 0` forces an unsigned 32-bit integer.
  return h >>> 0;
}

// seededRandom: a tiny deterministic pseudo-random in [0,1) from a numeric seed (sine trick). Same
// seed -> same value, which keeps mock data stable between renders and server / client.
/** Seeded pseudo-random in [0,1) from a numeric seed. */
export function seededRandom(seed: number): number {
  // Fraction part of sin(seed) * 10000.
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

// shortAddress: 'AbCd…WxYz' style shortening for long public keys.
export function shortAddress(address: string, chars = 4): string {
  if (address.length <= chars * 2 + 3) return address;
  return `${address.slice(0, chars)}…${address.slice(-chars)}`;
}
