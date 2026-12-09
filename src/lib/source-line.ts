import { EVIDENCE } from "./score";

/**
 * [TRIO-LENS-SOURCE-LINE 2026-12-09] Detoxcellence leg (spec opportunities/strategies/fattonic.md § 2026-12-03 16:2x,
 * strategies/detoxcellence.md § 2026-12-03; FatTonic's src/lib/source-line.ts is the reference build). The one line
 * under the band on every lens answer — the entry page a scan opens, and each room-result row: the rating's evidence
 * word, then its first cited study (doi, else PMID) and the date it was read; a row that cites no study names its
 * first source instead, and a row with neither says so in plain words. Plain text, never a link (Jukka 11-06,
 * DX-APP-INAPP-1106: no external website from the app). Nothing here is typed by hand: every word but the labels is
 * the row's own field.
 */
export const NO_STUDY = "no study cited";

type Cited = {
  evidence: number;
  studies?: { doi?: string; pmid?: string; accessed?: string }[];
  sources?: { name: string; retrieved?: string }[];
};

/** "2026-10-02" → the phone's own short date ("2 Oct 2026"), read as a calendar day (no time-zone shift). */
export function readOn(iso?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";
}

/** "Moderate evidence" — the Index's own word for the rating's evidence grade. */
export function evidenceWord(e: { evidence: number }): string {
  const w = EVIDENCE[e.evidence as 1 | 2 | 3] ?? "";
  return w ? `${w.charAt(0).toUpperCase()}${w.slice(1)} evidence` : "";
}

/** `count` adds "· N studies" (the entry page, where the old evidence line carried it); room rows stay short. */
export function sourceLine(e: Cited, opts: { count: boolean } = { count: false }): string {
  const word = evidenceWord(e);
  const st = e.studies?.find((s) => s.doi || s.pmid);
  const so = e.sources?.find((s) => s.name?.trim());
  let cite: string;
  if (st) {
    const read = readOn(st.accessed);
    cite = `${st.doi ? `doi:${st.doi}` : `PMID ${st.pmid}`}${read ? `, read ${read}` : ""}`;
  } else if (so) {
    const read = readOn(so.retrieved);
    cite = `${so.name.split(/ — |,/)[0].trim()}${read ? `, read ${read}` : ""}`;
  } else cite = NO_STUDY;
  const n = e.studies?.length ?? 0;
  const count = opts.count && n > 1 ? ` · ${n} studies` : "";
  return [word, cite].filter(Boolean).join(" · ") + count;
}
