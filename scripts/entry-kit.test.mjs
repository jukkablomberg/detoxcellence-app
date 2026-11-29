#!/usr/bin/env node
/**
 * [PORT-detoxcellence-exposure-app] 2026-11-29 — the exposure screen's record kit against its spec
 * (opportunities/strategies/detoxcellence.md § 2026-11-26 pattern port) and its web twin:
 *   - the mark's geometry equals the site's scripts/mark-svg.cjs on every row (the same picture on web and app);
 *   - "In the Index" = the six field facts; unfiltered-tap-water names PFAS;
 *   - "More in <room>" = six other rows of the room, highest burden first, never the entry itself;
 *   - the correction mail carries name + slug in the subject and nothing else; the share line is public fields only;
 *   - the provenance line reads the bundled Index (v1.8.0 · 17 Nov 2026);
 *   - the screen draws the parts in the spec's order, adds no Linking.openURL except mailto:, no study / DOI button,
 *     and no outcome or health word in any new label.
 *
 *   node --experimental-strip-types --test scripts/entry-kit.test.mjs   (npm test runs every scripts/*.test.mjs)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { register } from "node:module";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
register(pathToFileURL(resolve(here, "ts-resolve-hook.mjs")));
const kit = await import(pathToFileURL(resolve(root, "src/lib/entry-kit.ts")).href);
const { scoreItem, band, slugify } = await import(pathToFileURL(resolve(root, "src/lib/score.ts")).href);
const doc = JSON.parse(readFileSync(resolve(root, "src/data/exposures.json"), "utf8"));
const list = doc.rows.map((r) => { const score = scoreItem(r); return { ...r, slug: slugify(r.name), score, band: band(score).label }; });
const by = (slug) => list.find((e) => e.slug === slug);
const SITE = process.env.DETOXCELLENCE_SITE_REPO ?? resolve(root, "../repo");
const SCREEN = readFileSync(resolve(root, "app/(tabs)/(index,score,scan,swaps)/exposure/[slug].tsx"), "utf8");
const BANNED = /toxic|harmful|causes|\bsafe\b/i;

test("the mark is the web port's: same axes and centre, every inner vertex equal on all 189 rows", () => {
  const web = createRequire(import.meta.url)(resolve(SITE, "scripts/mark-svg.cjs"));
  assert.deepEqual(kit.CENTRE, web.CENTRE);
  kit.AXES.forEach((p, i) => { assert.ok(Math.abs(p.x - web.AXES[i].x) < 1e-9 && Math.abs(p.y - web.AXES[i].y) < 1e-9, `axis ${i}`); });
  for (const e of list) {
    const a = kit.innerPoints(e), b = web.innerPoints(e);
    a.forEach((p, i) => assert.ok(Math.abs(p.x - b[i].x) < 1e-9 && Math.abs(p.y - b[i].y) < 1e-9, `${e.slug} vertex ${i}`));
    assert.equal(kit.markLabel(e), web.markLabel(e));
  }
});

test("each vertex is the row's own number: hazard 10 reaches the top axis, 0 sits on the centre", () => {
  const [top] = kit.innerPoints({ hazard: 10, exposure: 0, persistence: 0 });
  assert.deepEqual([Math.round(top.x * 100) / 100, Math.round(top.y * 100) / 100], [Math.round(kit.AXES[0].x * 100) / 100, Math.round(kit.AXES[0].y * 100) / 100]);
  const [, bl] = kit.innerPoints({ hazard: 10, exposure: 0, persistence: 0 });
  assert.deepEqual(bl, { x: kit.CENTRE.x, y: kit.CENTRE.y });
});

test("In the Index: six field facts, unfiltered-tap-water names PFAS, labels carry no outcome word", () => {
  assert.equal(kit.FEATURES.length, 6);
  const tw = by("unfiltered-tap-water");
  assert.ok(tw, "unfiltered-tap-water is in the bundled Index");
  assert.equal(kit.features(tw).find((f) => f.label === "Names PFAS").yes, true);
  for (const e of list) {
    const f = kit.features(e);
    assert.equal(f.find((x) => x.label === "Cleaner swap listed").yes, !!e.swap && e.swap !== "—", e.slug);
    assert.equal(f.find((x) => x.label === "Study-cited").yes, (e.studies ?? []).length > 0, e.slug);
    assert.equal(f.find((x) => x.label === "Persistence ≥ 7").yes, e.persistence >= 7, e.slug);
  }
  for (const [label] of kit.FEATURES) assert.doesNotMatch(label, BANNED);
});

test("More in <room>: six others of the room on every entry, highest burden first, never itself", () => {
  for (const e of list) {
    const r = kit.relatedFor(e, list);
    assert.equal(r.length, 6, `${e.slug} (${e.room})`);
    assert.ok(r.every((x) => x.room === e.room && x.slug !== e.slug), e.slug);
    for (let i = 1; i < r.length; i++) assert.ok(r[i - 1].score < r[i].score || (r[i - 1].score === r[i].score && r[i - 1].name.localeCompare(r[i].name) <= 0), `${e.slug} order`);
  }
});

test("correction mail: our inbox, name + slug in the subject, no body; three rows; share line is public fields only", () => {
  const tw = by("unfiltered-tap-water");
  const m = kit.correctMail(tw, "rating");
  assert.equal(m, `mailto:hello@jukkablomberg.com?subject=${encodeURIComponent(`Detoxcellence: ${tw.name} (unfiltered-tap-water) — rating`)}`);
  assert.doesNotMatch(m, /[?&]body=/);
  assert.deepEqual(kit.CORRECT_ROWS.map(([, w]) => w), ["rating", "wrong study", "better swap"]);
  for (const [label] of kit.CORRECT_ROWS) assert.doesNotMatch(label, BANNED);
  assert.equal(kit.shareText(tw), `${tw.name} — Detox Score ${tw.score}/100 · ${tw.band} · Detoxcellence Exposure Index`);
});

test("the one provenance line reads the bundled Index", () => {
  assert.equal(kit.provenanceLine(doc), "Index v1.8.0 · 17 Nov 2026");
});

test("the screen: spec order, the header share, ?s=app share, mailto only, no study button, no outcome word", () => {
  const order = ["entry-mark", "entry-score", "act-share", "entry-swap", "entry-guidance", "entry-vermiculite", "entry-features", "entry-related", "sister-line", "entry-why", "entry-correct", "scan-another"];
  let at = -1;
  for (const id of order) {
    const i = SCREEN.indexOf(`"${id}"`);
    assert.ok(i > at, `${id} is drawn after the previous part`);
    at = i;
  }
  assert.match(SCREEN, /headerRight: \(\) => <ShareButton /);
  assert.match(SCREEN, /shareRecord\(\{ url: entryUrl\(e\.slug\)/);   // withAppSource (studio/share.tsx) adds ?s=app
  const opens = SCREEN.match(/Linking\.openURL\([^)]*\)/g) ?? [];
  assert.deepEqual(opens, ["Linking.openURL(correctMail(e, what)"]);
  assert.doesNotMatch(SCREEN, /studyUrl|doi\.org|Read the study/);
  const labels = [...SCREEN.matchAll(/label: "([^"]+)"/g)].map((m) => m[1]).concat(["In the Index", "Help keep it right", "More in"]);
  for (const l of labels) assert.doesNotMatch(l, BANNED, l);
});
