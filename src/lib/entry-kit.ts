/**
 * [PORT-detoxcellence-exposure-app] 2026-11-29 — the exposure screen's record kit, the pure half (no React Native), so
 * scripts/entry-kit.test.mjs runs it under Node. Spec of record: opportunities/strategies/detoxcellence.md
 * § 2026-11-26 (pattern port) — cells PT-01 PT-04 detoxcellence.exposure.app. The web twin is the site's
 * [PORT-detoxcellence-exposure-web] (repo/scripts/mark-svg.cjs, build.js FEATURES / correctHtml): same mark geometry,
 * the same six facts, the same three correction subjects.
 *
 * Field facts and thresholds only — no outcome or health words in any label (no medical claim, no generic-claim wording).
 */
import { burdenFirst, hasSwap, isOlderHome, isPFAS, type BandLabel } from "./score";

type Scored = { name: string; slug: string; room: string; hazard: number; exposure: number; persistence: number; score: number; band: BandLabel; swap: string; note?: string; older_home?: boolean; studies?: unknown[] };

/* ---------------- the exposure mark: the web port's geometry (mark-svg.cjs), in a 100-unit box ---------------- */
export const CENTRE = { x: 50, y: 60 } as const;
const R = 46;
/** Axis end points: Hazard top, Exposure bottom-left, Persistence bottom-right. */
export const AXES = [-90, 150, 30].map((deg) => ({ x: CENTRE.x + R * Math.cos((deg * Math.PI) / 180), y: CENTRE.y + R * Math.sin((deg * Math.PI) / 180) }));
const r2 = (n: number) => Math.round(n * 100) / 100;
const clamp10 = (v: number) => Math.max(0, Math.min(10, Number(v) || 0));
export const pts = (ps: { x: number; y: number }[]) => ps.map((p) => `${r2(p.x)},${r2(p.y)}`).join(" ");

/** The inner triangle: each vertex at value/10 along its axis — every vertex is the row's own number. */
export function innerPoints(e: { hazard: number; exposure: number; persistence: number }) {
  return [e.hazard, e.exposure, e.persistence].map((v, i) => {
    const k = clamp10(v) / 10;
    return { x: CENTRE.x + (AXES[i].x - CENTRE.x) * k, y: CENTRE.y + (AXES[i].y - CENTRE.y) * k };
  });
}

export const markLabel = (e: { name: string; hazard: number; exposure: number; persistence: number; score: number }) =>
  `${e.name}: hazard ${e.hazard}/10, exposure ${e.exposure}/10, persistence ${e.persistence}/10, Detox Score ${e.score}`;

/* ---------------- "In the Index": six yes / – facts, from fields only ---------------- */
export const FEATURES: readonly [string, (e: Scored) => boolean][] = [
  ["Names PFAS", (e) => isPFAS(e)],
  ["Older-home item", (e) => isOlderHome(e)],
  ["Cleaner swap listed", (e) => hasSwap(e)],
  ["Study-cited", (e) => (e.studies ?? []).length > 0],
  ["Persistence ≥ 7", (e) => e.persistence >= 7],
  ["Everyday exposure ≥ 7", (e) => e.exposure >= 7],
];
export const features = (e: Scored) => FEATURES.map(([label, test]) => ({ label, yes: test(e) }));

/* ---------------- "More in <room>": up to six others of the room, highest burden first ---------------- */
export function relatedFor<T extends Scored>(e: T, list: T[], n = 6): T[] {
  return list.filter((x) => x.room === e.room && x.slug !== e.slug).sort(burdenFirst).slice(0, n);
}

/* ---------------- share: the record's public page + one plain line (APP-SHARING-PLAN § 2) ---------------- */
export const shareText = (e: { name: string; score: number; band: BandLabel }) => `${e.name} — Detox Score ${e.score}/100 · ${e.band} · Detoxcellence Exposure Index`;

/* ---------------- "Help keep it right": our inbox, name + slug in the subject, no body ---------------- */
/** The app contact — the inbox the site's APP_CONTACT uses (repo/build.js). */
export const CONTACT = "hello@jukkablomberg.com";
export const CORRECT_ROWS = [
  ["Wrong rating", "rating"],
  ["Wrong study", "wrong study"],
  ["Better swap", "better swap"],
] as const;
export const correctMail = (e: { name: string; slug: string }, what: string) =>
  `mailto:${CONTACT}?subject=${encodeURIComponent(`Detoxcellence: ${e.name} (${e.slug}) — ${what}`)}`;

/* ---------------- the one provenance line (APP-STANDARD § 8.7) ---------------- */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function provenanceLine(doc: { version: string; released: string }): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(doc.released ?? "");
  const when = m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : doc.released;
  return `Index v${doc.version} · ${when}`;
}
