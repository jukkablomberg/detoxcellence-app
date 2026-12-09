#!/usr/bin/env node
/** The Detox lens (src/lib/lens.ts + src/data/lens-detoxcellence.json) against the engine's labels and the bundled
 *  Index: every label the engine tags 'detoxcellence' is mapped, every mapped row exists, a multi-row entry carries
 *  its question, offer() never answers silently, and the room check orders by the Index's own score. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { register } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
register(pathToFileURL(resolve(here, "ts-resolve-hook.mjs")));
const { LENS, offer, roomCheck, rowsFor, splitRoom, isFine, BEST_BAND, ARRIVAL_SLUGS, arrivalRows, arrivalCheck } = await import(pathToFileURL(resolve(root, "src/lib/lens.ts")).href);
const { sourceLine } = await import(pathToFileURL(resolve(root, "src/lib/source-line.ts")).href);
const { scoreItem, slugify, band } = await import(pathToFileURL(resolve(root, "src/lib/score.ts")).href);
const labels = JSON.parse(readFileSync(resolve(root, "modules/health-camera/labels.json"), "utf8")).labels;
const rows = JSON.parse(readFileSync(resolve(root, "src/data/exposures.json"), "utf8")).rows.map((r) => ({ ...r, slug: slugify(r.name), score: scoreItem(r) }));
const bySlug = (s) => rows.find((r) => r.slug === s);

test("every engine label with lens 'detoxcellence' is mapped, and nothing else", () => {
  const detox = labels.filter((l) => (l.lens ?? []).includes("detoxcellence")).map((l) => l.id).sort();
  assert.deepEqual(Object.keys(LENS).sort(), detox);
});
test("every mapped row resolves in the bundled Index; multi-row entries ask one question", () => {
  for (const [label, e] of Object.entries(LENS)) {
    const rs = rowsFor(label);
    assert.ok(rs.length >= 1, label);
    for (const s of rs) assert.ok(bySlug(s), `${label} → ${s}`);
    if (rs.length > 1) assert.ok(e.ask && e.ask.endsWith("?"), `${label} has rows but no question`);
  }
});
test("offer: ≤ 3 lens chips, an off-lens best guess named, never a silent single answer", () => {
  const o = offer([{ label: "food:avocado", score: 0.2 }, { label: "object:nonstick-pan", score: 0.1 }, { label: "object:cast-iron-pan", score: 0.09 }, { label: "object:stainless-steel-pan", score: 0.08 }, { label: "object:canned-food", score: 0.07 }]);
  assert.equal(o.offTopic.label, "food:avocado");
  assert.deepEqual(o.picks.map((c) => c.label), ["object:nonstick-pan", "object:cast-iron-pan", "object:stainless-steel-pan"]);
});
test("room check: each row once, highest burden (lowest Detox Score) first, top swap = first with a swap", () => {
  const ranked = [{ label: "object:glass-food-container", score: 0.2 }, { label: "object:nonstick-pan", score: 0.19 }, { label: "object:scented-candle", score: 0.18 }, { label: "drink:cola", score: 0.17 }, { label: "object:nonstick-pan", score: 0.1 }];
  const { seen, top } = roomCheck(ranked, bySlug);
  assert.equal(new Set(seen.map((x) => x.entry.slug)).size, seen.length);
  for (let i = 1; i < seen.length; i++) assert.ok(seen[i - 1].entry.score <= seen[i].entry.score);
  assert.equal(top.entry.slug, seen.find((x) => x.entry.swap !== "—").entry.slug);
  assert.ok(!seen.some((x) => x.label === "drink:cola"));
});

// [DX-ARRIVAL-CHECK] 2026-12-07 — the two lists, the arrival tick list, nothing off the phone.
const DEMO = [{ label: "object:plastic-water-bottle", score: 0.152 }, { label: "object:shampoo-bottle", score: 0.112 }, { label: "object:plastic-food-container", score: 0.088 }, { label: "drink:cola", score: 0.085 }, { label: "drink:energy-drink", score: 0.073 }, { label: "object:phone-screen-night", score: 0.068 }, { label: "object:takeout-container", score: 0.066 }, { label: "object:glass-food-container", score: 0.062 }];
test("the demo-photo ranking in this test is scan-demo.ts's DEMO_RESULT, byte for byte", () => {
  const src = readFileSync(resolve(root, "src/lib/scan-demo.ts"), "utf8");
  for (const d of DEMO) assert.ok(src.includes(`{ label: "${d.label}", score: ${d.score} }`), d.label);
});
test("the best band is the Index's own top band (band(100)), not a new threshold", () => {
  assert.equal(BEST_BAND, band(100).label);
  assert.equal(BEST_BAND, "Minimal");
});
test("a planted best-band row WITH a swap lands in 'fine as it is', never in 'worth swapping' or the top swap", () => {
  const planted = { slug: "planted-best-band", name: "Planted", score: 85, swap: "Something else" };
  assert.equal(band(planted.score).label, BEST_BAND);
  const worse = { slug: "worse", name: "Worse", score: 30, swap: "A swap" };
  const { worth, fine } = splitRoom([{ entry: worse }, { entry: planted }]);
  assert.ok(fine.some((x) => x.entry.slug === "planted-best-band"), "planted best-band row is not in the fine list");
  assert.ok(!worth.some((x) => x.entry.slug === "planted-best-band"), "planted best-band row is in the worth-swapping list");
  assert.deepEqual(worth.map((x) => x.entry.slug), ["worse"]);
});
test("a row with no swap ('—') is fine as it is in any band; the lists partition the seen rows", () => {
  assert.equal(isFine({ score: 75, swap: "—" }), true);
  assert.equal(isFine({ score: 75, swap: "Glass" }), false);
  const { seen, worth, fine, top } = roomCheck(DEMO, bySlug);
  assert.equal(worth.length + fine.length, seen.length);
  assert.deepEqual(fine.map((x) => x.entry.slug), ["glass-food-storage"]);
  assert.deepEqual(worth.map((x) => x.entry.slug), ["heating-food-in-plastic", "bottled-water-plastic", "hot-greasy-takeout-containers", "conventional-shampoo"]);
  for (let i = 1; i < worth.length; i++) assert.ok(worth[i - 1].entry.score <= worth[i].entry.score);
  assert.equal(top.entry.slug, worth[0].entry.slug);
});
test("arrival: all 12 rows resolve by slug in the bundled Index; a missing slug stops (throws), never a typed row", () => {
  assert.equal(ARRIVAL_SLUGS.length, 12);
  assert.deepEqual(arrivalRows(bySlug).map((e) => e.slug), [...ARRIVAL_SLUGS]);
  const holed = (s) => (s === "cast-iron-cookware" ? undefined : bySlug(s));
  assert.throws(() => arrivalRows(holed), /arrival row cast-iron-cookware is not in the bundled Index/);
});
test("arrival on the demo photo: the tick list is what the camera missed; ticked rows join the two lists", () => {
  const none = arrivalCheck(DEMO, bySlug, []);
  assert.equal(none.missed.length, 11);
  assert.ok(!none.missed.some((e) => e.slug === "glass-food-storage"));
  assert.deepEqual(none.seen.map((x) => x.entry.slug), roomCheck(DEMO, bySlug).seen.map((x) => x.entry.slug));
  const two = arrivalCheck(DEMO, bySlug, ["nonstick-ptfe-cookware", "cast-iron-cookware"]);
  assert.equal(two.worth[0].entry.slug, "nonstick-ptfe-cookware");
  assert.equal(two.top.entry.slug, "nonstick-ptfe-cookware");
  assert.ok(two.fine.some((x) => x.entry.slug === "cast-iron-cookware"));
  assert.equal(two.missed.length, 11);
});
test("a rating with no cited study prints its evidence word and says so in plain words (src/lib/source-line.ts)", () => {
  assert.equal(sourceLine(bySlug("glass-food-storage")), "Strong evidence · no study cited");
  assert.equal(sourceLine(bySlug("ceramic-coated-nonstick-pans")), "Emerging evidence · no study cited");
  assert.match(sourceLine(bySlug("nonstick-ptfe-cookware")), /^\w+ evidence · doi:10\./);
});
test("nothing leaves the phone: the lens and the scan screen make no request and store no room record or tick", () => {
  const lens = readFileSync(resolve(root, "src/lib/lens.ts"), "utf8");
  const scan = readFileSync(resolve(root, "app/(tabs)/(scan)/scan.tsx"), "utf8");
  assert.doesNotMatch(lens, /fetch\(|XMLHttpRequest|AsyncStorage|firebase|analytics/);
  assert.doesNotMatch(scan, /fetch\(|XMLHttpRequest|AsyncStorage\.setItem|firebase|analytics/);
  assert.ok(!/recordScan\([^)]*ticked/.test(scan));
});
test("compliance: no 'non-toxic' or 'PFAS-free' wording on the scan screen or in the lens", () => {
  for (const f of ["src/lib/lens.ts", "app/(tabs)/(scan)/scan.tsx"]) assert.doesNotMatch(readFileSync(resolve(root, f), "utf8"), /non-?toxic|PFAS-free/i, f);
});
