// =====================================================================================
// FILE: src/lib/txline/countries.ts  -  COUNTRY NAME -> { flag ISO code, 3-letter code } LOOKUP
// (used by the LIVE TxLINE client)
// =====================================================================================
// KEYWORDS: lookup table (Record<string, Country>), normalisation (trim + lowercase), graceful
// fallback (derived code, no flag).
// CROSS-Q: WHY a table?  A: the live feed gives only team NAMES; the UI needs a flagcdn ISO code
// and a short code. WHY a fallback?  A: unknown countries must still render (a code chip instead of
// a broken image).
/**
 * Maps national-team names (as TxLINE returns them) to a flagcdn ISO code and a
 * short 3-letter code, so live fixtures render with real flags. Falls back to a
 * derived code (and no flag) for anything not listed.
 */

// Country shape: iso for flagcdn and the 3-letter display code.
interface Country {
  // Examples: 'br' (Brazil), 'gb-eng' (England uses a sub-national flag code).
  iso: string; // flagcdn code (e.g. "br", "gb-eng")
  code: string; // 3-letter display code
}

// MAP keys are LOWERCASE names so lookup is case-insensitive. Aliases (usa / united states, korea
// republic / south korea) map to the same entry.
const MAP: Record<string, Country> = {
  argentina: { iso: "ar", code: "ARG" },
  australia: { iso: "au", code: "AUS" },
  austria: { iso: "at", code: "AUT" },
  belgium: { iso: "be", code: "BEL" },
  brazil: { iso: "br", code: "BRA" },
  cameroon: { iso: "cm", code: "CMR" },
  canada: { iso: "ca", code: "CAN" },
  chile: { iso: "cl", code: "CHI" },
  colombia: { iso: "co", code: "COL" },
  "costa rica": { iso: "cr", code: "CRC" },
  croatia: { iso: "hr", code: "CRO" },
  denmark: { iso: "dk", code: "DEN" },
  ecuador: { iso: "ec", code: "ECU" },
  egypt: { iso: "eg", code: "EGY" },
  england: { iso: "gb-eng", code: "ENG" },
  france: { iso: "fr", code: "FRA" },
  germany: { iso: "de", code: "GER" },
  ghana: { iso: "gh", code: "GHA" },
  greece: { iso: "gr", code: "GRE" },
  iran: { iso: "ir", code: "IRN" },
  italy: { iso: "it", code: "ITA" },
  "ivory coast": { iso: "ci", code: "CIV" },
  japan: { iso: "jp", code: "JPN" },
  mexico: { iso: "mx", code: "MEX" },
  morocco: { iso: "ma", code: "MAR" },
  myanmar: { iso: "mm", code: "MYA" },
  netherlands: { iso: "nl", code: "NED" },
  nigeria: { iso: "ng", code: "NGA" },
  norway: { iso: "no", code: "NOR" },
  panama: { iso: "pa", code: "PAN" },
  paraguay: { iso: "py", code: "PAR" },
  peru: { iso: "pe", code: "PER" },
  poland: { iso: "pl", code: "POL" },
  portugal: { iso: "pt", code: "POR" },
  qatar: { iso: "qa", code: "QAT" },
  "saudi arabia": { iso: "sa", code: "KSA" },
  scotland: { iso: "gb-sct", code: "SCO" },
  senegal: { iso: "sn", code: "SEN" },
  serbia: { iso: "rs", code: "SRB" },
  "south korea": { iso: "kr", code: "KOR" },
  "korea republic": { iso: "kr", code: "KOR" },
  spain: { iso: "es", code: "ESP" },
  sweden: { iso: "se", code: "SWE" },
  switzerland: { iso: "ch", code: "SUI" },
  tunisia: { iso: "tn", code: "TUN" },
  turkey: { iso: "tr", code: "TUR" },
  "united states": { iso: "us", code: "USA" },
  usa: { iso: "us", code: "USA" },
  uruguay: { iso: "uy", code: "URU" },
  vietnam: { iso: "vn", code: "VIE" },
  wales: { iso: "gb-wls", code: "WAL" },
};

// resolveCountry(name): always returns something renderable.
export function resolveCountry(name: string): Country {
  // Normalise (trim + lowercase) and look it up.
  const hit = MAP[name.trim().toLowerCase()];
  // Known country -> return the entry.
  if (hit) return hit;
  // Fallback: derive a 3-letter code, no flag (Flag component shows the code).
  // Unknown: strip non-letters, take 3 chars, uppercase (e.g. 'New Zealand' -> 'NEW'); 'UNK' if
  // nothing is left.
  const code = name.replace(/[^a-zA-Z]/g, "").slice(0, 3).toUpperCase() || "UNK";
  // iso '' tells <Flag> to draw a text chip instead of requesting an image.
  return { iso: "", code };
}
