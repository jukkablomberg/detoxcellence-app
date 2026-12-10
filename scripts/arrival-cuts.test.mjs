#!/usr/bin/env node
/**
 * [DX-PREVIEW-OTA-CUTS] the three cuts Jukka approved on 2026-12-07 (`dx-arrival-cuts: all`, queues/jukka-did.md):
 * the room-check result has ONE action and no repeated banner, and the home-check verdict carries no explaining
 * paragraph. Runs in `npm test` (node --test scripts/*.test.mjs). No package.json script (a script entry is a
 * fingerprint source: FatTonic's d65e1f5).
 * `node --experimental-strip-types --no-warnings scripts/arrival-cuts.test.mjs --redproof` plants each cut thing
 * back in a temp copy and requires each to fail with its own name, then the clean tree to pass.
 *
 * Named failures:
 *   "cut 1: verdict paragraph"   the verdict card draws the room's explaining sentence (r.first, "Retire scratched nonstick…")
 *   "cut 2: second action"       the room result draws the "Search the Index…" field beside "Check another room"
 *   "cut 3: top swap banner"     the room result draws a "Top swap" banner (it repeats the first "Worth swapping" row)
 *   "kept: one action"           the room result lost "Check another room" (the cut must not take the one action with it)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");
const APP = process.env.ARRIVAL_CUTS_APP ?? resolve(root, "app");
const SCAN = "(tabs)/(scan)/scan.tsx";
const SCORE = "(tabs)/(score)/score.tsx";
/** JSX only: comments are stripped so a comment naming a cut never counts as the cut thing. */
const code = (rel) => readFileSync(join(APP, rel), "utf8").replace(/\{\/\*[\s\S]*?\*\/\}/g, "").replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

/** The JSX of the room-result block: from `mode.k === "room" ?` to the next top-level mode block. */
function roomBlock(s) {
  const a = s.indexOf('mode.k === "room" ? (() =>');
  assert.ok(a >= 0, "kept: one action — the room-result block is not found");
  const b = s.indexOf('{mode.k === "home" ?', a);
  return s.slice(a, b < 0 ? undefined : b);
}

test("cut 1: verdict paragraph — the verdict card draws no explaining sentence", () => {
  const s = code(SCORE);
  const a = s.indexOf("function Verdict(");
  assert.ok(a >= 0, "cut 1: verdict paragraph — Verdict() not found");
  const v = s.slice(a, s.indexOf("\nfunction ", a + 10));
  assert.ok(!/\br\.first\b/.test(v), "cut 1: verdict paragraph — Verdict() renders r.first again");
});

test("cut 2: second action — the search field is drawn on the pick screen only", () => {
  const s = code(SCAN);
  const i = s.indexOf('placeholder="Search the Index…"');
  assert.ok(i >= 0, "cut 2: second action — the pick screen's search field is gone (positive control)");
  const guard = s.slice(s.lastIndexOf("{mode.k ===", i), i);
  assert.ok(!/mode\.k === "room"/.test(guard), "cut 2: second action — the search field is drawn on the room result");
  assert.ok(!roomBlock(s).includes("Search the Index"), "cut 2: second action — the room block draws a search field");
});

test("cut 3: top swap banner — no banner repeats the first worth-swapping row", () => {
  const r = roomBlock(code(SCAN));
  assert.ok(!/Top swap|room-top-swap|r\.top\b/.test(r), "cut 3: top swap banner — the room result draws r.top / 'Top swap'");
});

test("kept: one action — 'Check another room' stays on the room result", () => {
  assert.ok(roomBlock(code(SCAN)).includes('title="Check another room"'), "kept: one action — 'Check another room' is gone");
});

const MUTANTS = [
  ["cut 1: verdict paragraph", SCORE, "the verdict paragraph returns",
    (s) => s.replace('<Card testID="result" style={{ gap: space.m }}>', '<Card testID="result" style={{ gap: space.m }}>\n      <Text style={type.body(14, s.t.ink)}>{r.first}</Text>')],
  ["cut 2: second action", SCAN, "the search field returns beside 'Check another room'",
    (s) => s.replace('{mode.k === "pick" ? (\n        <View style={{ gap: space.s }}>\n          <TextInput', '{mode.k === "pick" || mode.k === "room" ? (\n        <View style={{ gap: space.s }}>\n          <TextInput')],
  ["cut 3: top swap banner", SCAN, "the Top swap banner returns",
    (s) => s.replace('<View style={{ gap: space.s }} testID="room-result">', '<View style={{ gap: space.s }} testID="room-result">\n            {r.top ? <Tile testID="room-top-swap"><Text>Top swap · {r.top.entry.name}</Text></Tile> : null}')],
  ["kept: one action", SCAN, "the one action is cut with the rest",
    (s) => s.replace('<Button title="Check another room"', '<Button title="Again"')],
];

if (process.argv.includes("--redproof")) {
  let bad = 0;
  const run = (dir) => spawnSync(process.execPath, ["--test", fileURLToPath(import.meta.url)], { encoding: "utf8", env: { ...process.env, ARRIVAL_CUTS_APP: dir } });
  for (const [name, rel, what, mutate] of MUTANTS) {
    const tmp = mkdtempSync(join(tmpdir(), "dx-arrival-cuts-redproof-"));
    cpSync(resolve(root, "app"), tmp, { recursive: true });
    const src = readFileSync(join(tmp, rel), "utf8");
    const planted = mutate(src);
    if (planted === src) { console.error(`  MISS  ${what}: the plant did not apply (the source moved)`); bad++; rmSync(tmp, { recursive: true, force: true }); continue; }
    writeFileSync(join(tmp, rel), planted);
    const r = run(tmp);
    const out = `${r.stdout}${r.stderr}`;
    const red = r.status !== 0 && new RegExp(`not ok \\d+ - ${name} —`).test(out);
    console.error(`  ${red ? "RED " : "MISS"}  ${what} → ${red ? `"${name}"` : `exit ${r.status}, message not found`}`);
    if (!red) bad++;
    rmSync(tmp, { recursive: true, force: true });
  }
  const clean = run(resolve(root, "app"));
  console.error(`  ${clean.status === 0 ? "GREEN" : "FAIL "}  the clean tree`);
  if (clean.status !== 0) bad++;
  console.error(bad ? `arrival-cuts redproof: ${bad} did not behave` : `arrival-cuts redproof: ${MUTANTS.length}/${MUTANTS.length} RED by name, clean tree green`);
  process.exit(bad ? 1 : 0);
}
