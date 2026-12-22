/**
 * Product picker on an LPO line (Odaflow review sheet).
 *
 * Supermarket wording rarely reads like the ERP name: Khetia writes
 * "SPICE TOP FOOD TEA MASALA PWD. 50G JAR" for "T/F TEA MASALA 50GM (JAR)". The picker
 * search needs every word to match, so the LPO wording is tried as written, then with
 * abbreviations spelled out, then with leading words dropped until something matches.
 * Results put the line's own size and container (JAR, POUCH) first.
 */

const ABBREVIATIONS: Record<string, string> = {
  PWD: "POWDER",
  PWDR: "POWDER",
  GRD: "GROUND",
  WHOL: "WHOLE",
  J: "JAR",
  JA: "JAR",
  PO: "POUCH",
  POU: "POUCH",
  POUC: "POUCH",
  CUMMIN: "CUMIN",
};

/** Words an LPO adds that the ERP name may not have ("TEA MASALA PWD." → "T/F TEA MASALA"). */
const DESCRIPTORS = new Set(["POWDER", "GROUND", "WHOLE"]);

const CONTAINERS = ["JAR", "POUCH", "TIN", "BOTTLE", "SACHET", "PP"] as const;

function words(text: string): string[] {
  return text
    .toUpperCase()
    .split(/\s+/)
    .map((w) => w.replace(/^[^A-Z0-9]+|[^A-Z0-9]+$/g, ""))
    .filter(Boolean);
}

const isSizeWord = (w: string) => /^\d+(?:\.\d+)?(?:G|GM|GMS|KG|ML|L|LTR)?$/.test(w);

/** Search texts to try in order for an LPO line, most specific first. */
export function lpoPickerQueries(name: string | undefined, packSize: string | undefined): string[] {
  const asWritten = [name, packSize].filter(Boolean).join(" ").trim();
  const spelled = words(asWritten).map((w) => ABBREVIATIONS[w] ?? w);
  const productWords = (list: string[]) =>
    list.filter((w) => !isSizeWord(w) && !CONTAINERS.includes(w as (typeof CONTAINERS)[number])).length;
  const queries = [asWritten];
  // Drop leading words ("SPICE", "SWEET CKL") while two product words are left; at each step
  // also try without POWDER/GROUND/WHOLE. Never search on one word ("POWDER 50G").
  for (let i = 0; i < spelled.length; i++) {
    const rest = spelled.slice(i);
    if (i > 0 && productWords(rest) < 2) break;
    queries.push(rest.join(" "));
    const plain = rest.filter((w) => !DESCRIPTORS.has(w));
    if (plain.length < rest.length && productWords(plain) >= 2) queries.push(plain.join(" "));
  }
  return [...new Set(queries.filter(Boolean))];
}

function sizeKey(text: string | undefined): string {
  const m = String(text ?? "").toUpperCase().match(/(\d+(?:\.\d+)?)\s*(KG|GMS|GM|G|ML|LTR|L)\b/);
  if (!m) return "";
  const unit = m[2] === "GM" || m[2] === "GMS" ? "G" : m[2] === "LTR" ? "L" : m[2];
  return `${Number(m[1])}${unit}`;
}

function containerOf(text: string | undefined): string {
  const all = words(String(text ?? "")).map((w) => ABBREVIATIONS[w] ?? w);
  return CONTAINERS.find((c) => all.includes(c)) ?? "";
}

/** Products of the line's size first, then of its container, keeping the server order otherwise. */
export function rankForLpoLine<T extends { name: string; size?: string | null }>(
  products: T[],
  line: { productName?: string; packSize?: string }
): T[] {
  const wantSize = sizeKey(line.packSize) || sizeKey(line.productName);
  const wantContainer = containerOf(line.productName);
  const score = (p: T) => {
    const size = sizeKey(p.size ?? "") || sizeKey(p.name);
    let s = 0;
    if (wantSize && size === wantSize) s += 2;
    if (wantContainer && containerOf(p.name) === wantContainer) s += 1;
    return s;
  };
  return products
    .map((p, i) => ({ p, i, s: score(p) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.p);
}
