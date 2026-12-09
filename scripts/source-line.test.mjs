#!/usr/bin/env node
/**
 * [TRIO-LENS-SOURCE-LINE] Detoxcellence leg — the line under the band on every lens answer (src/lib/source-line.ts,
 * drawn on the entry page a scan opens, app/(tabs)/(index,score,scan,swaps)/exposure/[slug].tsx, and on every
 * room-result row, RoomRow in app/(tabs)/(scan)/scan.tsx). Runs in `npm test` (node --test scripts/*.test.mjs);
 * `node --experimental-strip-types --no-warnings scripts/source-line.test.mjs --redproof` plants one defect per rule
 * in a temp copy and requires each to fail with its own name, then the clean tree to pass. No package.json script
 * (a script entry is a fingerprint source: FatTonic's d65e1f5).
 *
 * Named failures:
 *   "line: no-study wording"   a planted row with no study and no source does not read "<Word> evidence · no study cited"
 *   "line: study or date"      a cited row's line lacks its first study (doi / PMID) or that study's read date
 *   "line: evidence word"      a line does not open with the Index's evidence word for the row
 *   "line: not a link"         the line is wrapped in a link or opens a URL (Jukka 11-06: no external website)
 *   "line: not under band"     the entry page or a room row does not draw the line, or draws it twice
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { spawnSync } from "node:child_process";
import { register } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const LIB = process.env.SOURCE_LINE_LIB ?? resolve(root, "src/lib");
const APP = process.env.SOURCE_LINE_APP ?? resolve(root, "app");
const ENTRY = "(tabs)/(index,score,scan,swaps)/exposure/[slug].tsx";
const SCAN = "(tabs)/(scan)/scan.tsx";

const MUTANTS = [
  ["line: no-study wording", "lib/source-line.ts", "a row with no study and no source gets an empty cite", (s) => s.replace("} else cite = NO_STUDY;", '} else cite = "";')],
  ["line: study or date", "lib/source-line.ts", "the study's read date is dropped", (s) => s.replace('${read ? `, read ${read}` : ""}`;\n  } else if', '`;\n  } else if')],
  ["line: evidence word", "lib/source-line.ts", "the evidence word is dropped", (s) => s.replace("return [word, cite]", "return [cite]")],
  ["line: not a link", "app/" + ENTRY, "the entry line becomes a link", (s) => s.replace('selectable testID="source-line">', 'selectable testID="source-line" onPress={() => Linking.openURL("https://doi.org/")}>')],
  ["line: not under band", "app/" + SCAN, "the room row loses the line", (s) => s.replace("{sourceLine(x.entry)}", "{null}")],
];

if (process.argv.includes("--redproof")) {
  const HOOK = ["--experimental-strip-types", "--no-warnings"];
  let bad = 0;
  for (const [name, rel, what, mutate] of MUTANTS) {
    const tmp = mkdtempSync(join(tmpdir(), "dx-source-line-redproof-"));
    cpSync(resolve(root, "src/lib"), join(tmp, "lib"), { recursive: true });
    cpSync(resolve(root, "app"), join(tmp, "app"), { recursive: true });
    // the lib reads ../data (exposures.json) relative to itself: give the copy the same neighbour
    mkdirSync(join(tmp, "data"), { recursive: true });
    cpSync(resolve(root, "src/data"), join(tmp, "data"), { recursive: true });
    const target = join(tmp, rel);
    const src = readFileSync(target, "utf8");
    const planted = mutate(src);
    if (planted === src) { console.error(`  MISS  ${what}: the plant did not apply (the source moved)`); bad++; rmSync(tmp, { recursive: true, force: true }); continue; }
    writeFileSync(target, planted);
    const r = spawnSync(process.execPath, [...HOOK, "--test", fileURLToPath(import.meta.url)], { encoding: "utf8", env: { ...process.env, SOURCE_LINE_LIB: join(tmp, "lib"), SOURCE_LINE_APP: join(tmp, "app") } });
    const out = `${r.stdout}${r.stderr}`;
    const red = r.status !== 0 && out.includes(name);
    console.error(`  ${red ? "RED " : "MISS"}  ${what} → ${red ? `"${name}"` : `exit ${r.status}, message not found`}`);
    if (!red) { bad++; console.error(out.split("\n").slice(-12).join("\n")); }
    rmSync(tmp, { recursive: true, force: true });
  }
  const clean = spawnSync(process.execPath, [...HOOK, "--test", fileURLToPath(import.meta.url)], { encoding: "utf8", env: { ...process.env, SOURCE_LINE_LIB: "", SOURCE_LINE_APP: "" } });
  console.error(`  ${clean.status === 0 ? "GREEN" : "RED "}  the clean tree`);
  if (bad || clean.status !== 0) { console.error(`source-line redproof: ${bad} plant(s) not caught${clean.status ? ", clean tree RED" : ""}`); process.exit(1); }
  console.error(`source-line redproof: OK — ${MUTANTS.length} plants each RED with their named message; clean tree GREEN`);
  process.exit(0);
}

register(pathToFileURL(resolve(here, "ts-resolve-hook.mjs")));
const lib = process.env.SOURCE_LINE_LIB || resolve(root, "src/lib");
const app = process.env.SOURCE_LINE_APP || resolve(root, "app");
const SL = await import(pathToFileURL(join(lib, "source-line.ts")).href);
const { EVIDENCE, slugify } = await import(pathToFileURL(join(lib, "score.ts")).href);
const rows = JSON.parse(readFileSync(resolve(root, "src/data/exposures.json"), "utf8")).rows;
const word = (r) => `${EVIDENCE[r.evidence][0].toUpperCase()}${EVIDENCE[r.evidence].slice(1)} evidence`;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

test("line: no-study wording — a planted row, and every Index row without a study or source, says so in plain words", () => {
  const planted = { ...rows.find((r) => r.studies?.length), studies: undefined, sources: undefined, evidence: 2 };
  assert.equal(SL.sourceLine(planted), "Moderate evidence · no study cited", "line: no-study wording — planted row");
  const bare = rows.filter((r) => !r.studies?.length && !r.sources?.length);
  assert.ok(bare.length >= 30, `line: no-study wording — only ${bare.length} bare rows (37 on 12-09)`);
  for (const r of bare) assert.equal(SL.sourceLine(r), `${word(r)} · no study cited`, `line: no-study wording — ${r.name}`);
});

test("line: study or date — every cited row names its first study and the date it was read", () => {
  let n = 0;
  for (const r of rows.filter((r) => r.studies?.length)) {
    n++;
    const st = r.studies.find((s) => s.doi || s.pmid);
    const l = SL.sourceLine(r);
    const id = st.doi ? `doi:${st.doi}` : `PMID ${st.pmid}`;
    const [y, m, d] = st.accessed.split("-").map(Number);
    const dated = l.includes(", read ") && l.includes(String(y)) && (l.includes(MON[m - 1]) || l.includes(String(d)));
    assert.ok(l.includes(id) && dated, `line: study or date — ${r.name} reads ${JSON.stringify(l)}`);
  }
  assert.ok(n >= 150, `line: study or date — only ${n} cited rows (152 on 12-09)`);
  const sourceOnly = { evidence: 1, sources: [{ name: "US EPA — a page title, with a comma", retrieved: "2026-10-02" }] };
  const l = SL.sourceLine(sourceOnly);
  assert.ok(l.startsWith("Emerging evidence · US EPA, read ") && l.includes("2026"), `line: study or date — a source-only row reads ${JSON.stringify(l)}`);
  const counted = SL.sourceLine(rows.find((r) => r.studies?.length === 3), { count: true });
  assert.ok(counted.endsWith(" · 3 studies"), `line: study or date — the entry page's count is lost: ${counted}`);
});

test("line: evidence word — every line opens with the Index's evidence word", () => {
  for (const r of rows) assert.ok(SL.sourceLine(r).startsWith(`${word(r)} · `), `line: evidence word — ${r.name} reads ${JSON.stringify(SL.sourceLine(r))}`);
});

test("line: not a link / line: not under band — the entry page and every room row draw it once, as plain text", () => {
  const entry = readFileSync(join(app, ENTRY), "utf8");
  const scan = readFileSync(join(app, SCAN), "utf8");
  const uses = (src) => src.split("{sourceLine(").length - 1;
  assert.equal(uses(entry), 1, "line: not under band — the entry page");
  // the entry line sits in the score card, after the verdict pill and before the card closes
  const v = entry.indexOf("<VerdictPill band={e.band} />"), u = entry.indexOf("{sourceLine(e"), close = entry.indexOf("</Card>", v);
  assert.ok(v >= 0 && u > v && u < close, "line: not under band — the entry line left the score card");
  const row = scan.slice(scan.indexOf("function RoomRow"), scan.indexOf("function TickRow"));
  assert.equal(uses(row), 1, "line: not under band — the room row");
  const tag = (src, i) => src.slice(src.lastIndexOf("<Text", i), src.indexOf(">", src.indexOf("testID", src.lastIndexOf("<Text", i))) + 1);
  for (const [where, src, i] of [["entry", entry, u], ["room row", row, row.indexOf("{sourceLine(")]]) {
    const t = tag(src, i);
    assert.ok(!/onPress|Linking|openURL|accessibilityRole="link"/.test(t), `line: not a link — the ${where} line: ${t}`);
  }
  assert.ok(!/source-line[\s\S]{0,200}(openURL|openOutbound)/.test(entry + row), "line: not a link — a URL is opened beside the line");
  assert.ok(rows.every((r) => slugify(r.name)), "rows resolve");
});
