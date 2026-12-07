import lensFile from "../data/lens-detoxcellence.json";
import labelsFile from "../../modules/health-camera/labels.json";
import type { Scored } from "../../modules/health-camera/core";
import { band, burdenFirst, EVIDENCE, hasSwap } from "./score";

/**
 * The Detox lens (HEALTH-TRIO-DAY C2): engine label → Exposure Index row(s). Pure — no React Native — so the scan
 * screen, scripts/lens.test.mjs and scripts/lens-measure.mjs run the same code. The engine (modules/health-camera,
 * a byte copy of FatTonic's) ranks all 99 labels; this file decides what Detoxcellence offers from that ranking.
 * No new numbers: every row, score and swap shown comes from the Exposure Index.
 */
export type LensEntry = { row?: string; rows?: string[]; ask?: string };
export const LENS = lensFile.map as Record<string, LensEntry>;
type LabelMeta = { id: string; name: string; lens?: string[] };
const META = new Map((labelsFile.labels as LabelMeta[]).map((l) => [l.id, l]));

/** "a non-stick frying pan" → "Non-stick frying pan". */
export function displayName(label: string): string {
  const n = (META.get(label)?.name ?? label.split(":")[1].replace(/-/g, " ")).replace(/^(a|an) /, "");
  return n.charAt(0).toUpperCase() + n.slice(1);
}

export const rowsFor = (label: string): string[] => {
  const e = LENS[label];
  return e ? (e.rows ?? (e.row ? [e.row] : [])) : [];
};

export type Candidate = { label: string; score: number; name: string; rows: string[]; ask: string | null; inLens: boolean };

export function toCandidate(s: Scored): Candidate {
  const e = LENS[s.label];
  return { label: s.label, score: s.score, name: displayName(s.label), rows: rowsFor(s.label), ask: e?.ask ?? null, inLens: !!e };
}

/**
 * docs/scan-flow.md rule 2 — never a silent single answer: up to three lens candidates from the engine's ranking,
 * best first; when the engine's best guess is not something Detoxcellence rates (an avocado, a coffee), that guess,
 * named honestly.
 */
export function offer(ranked: Scored[]): { offTopic: Candidate | null; picks: Candidate[] } {
  const all = ranked.map(toCandidate);
  const offTopic = all[0] && !all[0].inLens ? all[0] : null;
  return { offTopic, picks: all.filter((c) => c.inLens).slice(0, 3) };
}

/**
 * ROOM CHECK — one photo of a room or a shelf → what the camera may have seen → the matching rows ordered by the
 * Index's own Detox Score (highest burden first) → the top swap. No room score (no new math). "May have seen" =
 * the lens labels among the engine's top ROOM_K. A label with a follow-up (rows + ask) contributes its FIRST row,
 * the default reading (nonstick → PTFE, a can → BPA lining, strawberries → conventional) — the reader opens it to
 * choose. Each row appears once.
 */
export const ROOM_K = 8;
export function roomCheck<E extends { slug: string; score: number; name: string; swap: string }>(ranked: Scored[], bySlug: (s: string) => E | undefined) {
  const seen: { label: string; name: string; entry: E }[] = [];
  for (const s of ranked.slice(0, ROOM_K)) {
    const slug = rowsFor(s.label)[0];
    const entry = slug ? bySlug(slug) : undefined;
    if (entry && !seen.some((x) => x.entry.slug === entry.slug)) seen.push({ label: s.label, name: displayName(s.label), entry });
  }
  seen.sort((a, b) => burdenFirst(a.entry, b.entry));
  const { worth, fine } = splitRoom(seen);
  const top = worth[0] ?? null;
  return { seen, worth, fine, top };
}

/**
 * [DX-ARRIVAL-CHECK] 2026-12-07 — the room result ends in two lists, from the Index's own bands and swap rule, no new
 * threshold: FINE AS IT IS = a row in the Index's best band (band(100), "Minimal") or a row with no swap ("—");
 * WORTH SWAPPING = every other row (it has a swap), highest burden first as before. The top swap is the first of it.
 */
export const BEST_BAND = band(100).label;
export const isFine = (e: { score: number; swap: string }) => band(e.score).label === BEST_BAND || !hasSwap(e);
export function splitRoom<X extends { entry: { score: number; swap: string } }>(seen: X[]) {
  return { worth: seen.filter((x) => !isFine(x.entry)), fine: seen.filter((x) => isFine(x.entry)) };
}

/**
 * ARRIVAL — a kitchen the reader did not furnish (a rental, a new home, a holiday let): the same camera pass, then a
 * tick list of these Index rows for what the camera missed. Rows by slug, never typed: a slug the bundled Index does
 * not hold throws (scripts/lens.test.mjs fails the build on it). Ticks live in the screen's state only — nothing is
 * stored or sent (row dx-room is open: no room record leaves the phone).
 */
export const ARRIVAL_SLUGS = [
  "unfiltered-tap-water", "carbon-filter-pitcher-water", "nonstick-ptfe-cookware", "ceramic-coated-nonstick-pans",
  "cast-iron-cookware", "stainless-steel-cookware", "plastic-cutting-boards", "black-plastic-kitchen-utensils",
  "plastic-wrap-on-hot-food", "imported-glazed-ceramic-dishware", "scented-candles-paraffin", "glass-food-storage",
] as const;
export const ARRIVAL_LABEL = "arrival:ticked";

export function arrivalRows<E extends { slug: string }>(bySlug: (s: string) => E | undefined): E[] {
  return ARRIVAL_SLUGS.map((s) => {
    const e = bySlug(s);
    if (!e) throw new Error(`arrival row ${s} is not in the bundled Index`);
    return e;
  });
}

/** The camera's room check, plus the rows the reader ticked; `missed` = the arrival rows the camera did not see. */
export function arrivalCheck<E extends { slug: string; score: number; name: string; swap: string }>(ranked: Scored[], bySlug: (s: string) => E | undefined, ticked: readonly string[]) {
  const cam = roomCheck(ranked, bySlug);
  const missed = arrivalRows(bySlug).filter((e) => !cam.seen.some((x) => x.entry.slug === e.slug));
  const seen = [...cam.seen];
  for (const e of missed) if (ticked.includes(e.slug)) seen.push({ label: ARRIVAL_LABEL, name: "", entry: e });
  seen.sort((a, b) => burdenFirst(a.entry, b.entry));
  const { worth, fine } = splitRoom(seen);
  return { seen, worth, fine, top: worth[0] ?? null, missed };
}

/** The entry page's evidence line for a rating that cites no study ("Emerging evidence"), else null. */
export const noStudyLine = (e: { evidence: number; studies?: unknown[] }) =>
  e.studies?.length || !EVIDENCE[e.evidence] ? null : `${EVIDENCE[e.evidence].charAt(0).toUpperCase()}${EVIDENCE[e.evidence].slice(1)} evidence`;
