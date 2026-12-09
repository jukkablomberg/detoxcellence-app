import { CameraView, useCameraPermissions } from "expo-camera";
import { useFocusEffect, useLocalSearchParams, useNavigation } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Image, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { available, classify, discard, labelPhoto, prepare } from "../../../modules/health-camera";
import type { Scored } from "../../../modules/health-camera/core";
import { bySlug, search, useIndex, type Entry } from "../../../src/lib/exposures";
import { ARRIVAL_LABEL, LENS, arrivalCheck, offer, roomCheck, type Candidate } from "../../../src/lib/lens";
import { sourceLine } from "../../../src/lib/source-line";
import { openEntry } from "../../../src/lib/nav";
import { readScans, recordScan, type ScanRecord } from "../../../src/lib/scan";
import { DEMO_PHOTO, DEMO_RESULT } from "../../../src/lib/scan-demo";
import { radius, space, type, useTheme, FIXED } from "../../../src/lib/theme";
import { BandPill, Body, Button, Heading, Label, Screen, Tile } from "../../../src/ui/primitives";
import { SectionTitle, Thumb, VerdictPill, useSurface } from "../../../src/ui/kit";
import { rowPhoto } from "../../../src/lib/photos";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * SCAN — [DX-APP-READER] 2026-11-02: third tab, route /scan (the Index is the front page); the Rooms list left (it is the
 * Index tab's chips). Was: the front page (docs/scan-flow.md, copied from FatTonic with the engine). Point the phone at a pan, a food
 * container, a candle, a shampoo → the engine (modules/health-camera, FatTonic's, byte-identical) ranks its labels on
 * the phone → this app's lens offers up to three "Is it…" chips → a tap opens that Exposure Index entry
 * (/exposure/<slug>). Where the row depends on it (coating, use, contents, organic or conventional) one follow-up tap.
 * ROOM CHECK: one photo of a room or a shelf → what the camera may have seen, as Index rows ordered by Detox Score →
 * the top swap. No room score. The photo is classified on the phone and deleted at once — nothing stored or sent.
 * [DX-ARRIVAL-CHECK] 2026-12-07: the result ends in two lists — worth swapping, fine as it is (src/lib/lens.ts
 * splitRoom: the Index's best band or no swap) — and "New kitchen" (a rental, a new home, a holiday let) runs the same
 * camera pass, then a tick list of the arrival rows the camera missed; a ticked row joins the two lists. Ticks live in
 * this screen's state only: never stored, never sent (row dx-room open).
 * Web export: no camera model — the target shows one real result (a CC0 photo classified by the same engine).
 */
type Purpose = "item" | "room" | "arrival";
type Mode =
  | { k: "home" }
  | { k: "camera"; purpose: Purpose }
  | { k: "working" }
  | { k: "pick"; offTopic: Candidate | null; picks: Candidate[] }
  | { k: "ask"; c: Candidate }
  | { k: "room"; arrival: boolean; ranked: Scored[]; ticked: string[] };

export default function ScanScreen() {
  const t = useTheme();
  const surf = useSurface();
  const insets = useSafeAreaInsets();
  const { list } = useIndex();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ go?: string; t?: string; demo?: string }>();
  const [mode, setMode] = useState<Mode>({ k: "home" });
  const [perm, requestPerm] = useCameraPermissions();
  const [error, setError] = useState<string | null>(null);
  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [query, setQuery] = useState("");
  const [ready, setReady] = useState(false);
  const cam = useRef<CameraView>(null);
  const busy = useRef(false);

  useFocusEffect(useCallback(() => void readScans().then(setScans), []));

  const home = useCallback(() => {
    if (busy.current) return;
    setError(null);
    setMode({ k: "home" });
  }, []);
  const away = mode.k !== "home" && mode.k !== "working";

  // Rule 4 — a way home from every state that is not home: the header back…
  useLayoutEffect(() => {
    navigation.setOptions({ headerLeft: away ? () => <BackToScan onPress={home} color={t.ink} /> : undefined });
  }, [navigation, away, home, t.ink]);

  // …the Scan tab itself (pressing it lands on the front page)…
  useEffect(() => {
    const subs: (() => void)[] = [];
    for (const nav of [navigation, navigation.getParent?.()]) {
      try {
        const n = nav as unknown as { addListener?: (type: "tabPress", cb: () => void) => () => void } | undefined;
        if (n?.addListener) subs.push(n.addListener("tabPress", home));
      } catch { /* this navigator has no tab events */ }
    }
    return () => subs.forEach((u) => u());
  }, [navigation, home]);

  // …Android's back button…
  useFocusEffect(
    useCallback(() => {
      if (Platform.OS !== "android" || !away) return undefined;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        home();
        return true;
      });
      return () => sub.remove();
    }, [away, home]),
  );

  // …and scanHome() from anywhere (the brand in every tab header, "Scan another" on an entry page).
  useEffect(() => {
    if (!params.t) return;
    home();
    if (params.go === "camera" && available) void openCamera("item");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.t]);

  // Web export only (no camera model): ?demo=<label> shows that label as the engine's best guess, so the acceptance
  // harness can drive every lens label through the same chips → entry path. Native builds never read it.
  useEffect(() => {
    if (available || !params.demo || !LENS[params.demo]) return;
    setMode({ k: "pick", ...offer([{ label: params.demo, score: 1 }, ...DEMO_RESULT.filter((d) => d.label !== params.demo)]) });
  }, [params.demo]);

  async function openCamera(purpose: Purpose) {
    setError(null);
    const p = perm?.granted ? perm : await requestPerm();
    if (!p.granted) {
      setError("Camera is off in the phone's Settings.");
      return;
    }
    void prepare().catch(() => undefined);
    setReady(false);
    setMode({ k: "camera", purpose });
  }

  function showResult(purpose: Purpose, ranked: Scored[]) {
    if (purpose !== "item") setMode({ k: "room", arrival: purpose === "arrival", ranked, ticked: [] });
    else setMode({ k: "pick", ...offer(ranked) });
  }

  async function shoot(purpose: Purpose) {
    if (busy.current || !cam.current) return;
    busy.current = true;
    let uri: string | null = null;
    try {
      // Capture FIRST, while the CameraView is mounted (FatTonic 10-07: unmounting mid-capture fails on iOS).
      const pic = await cam.current.takePictureAsync({ quality: 0.8, shutterSound: false });
      uri = pic?.uri ?? null;
      setMode({ k: "working" });
      if (!uri) throw new Error("no photo");
      showResult(purpose, await classify(uri, 8));
    } catch (e) {
      setError("Could not read that photo.");
      setMode({ k: "home" });
    } finally {
      discard(uri);
      busy.current = false;
    }
  }

  async function open(c: Candidate, slug: string) {
    const e = bySlug(slug);
    setScans(await recordScan({ label: c.label, slug, name: e?.name ?? c.name, at: Date.now() }));
    openEntry(slug); // the chips stay behind the entry page: back = "not this one — let me pick another"
  }

  function choose(c: Candidate) {
    if (c.rows.length === 1) void open(c, c.rows[0]);
    else setMode({ k: "ask", c });
  }

  if (mode.k === "camera") {
    const purpose = mode.purpose;
    return (
      <View style={{ flex: 1, backgroundColor: FIXED.camera }}>
        <CameraView ref={cam} style={{ flex: 1 }} facing="back" onCameraReady={() => setReady(true)} />
        <View style={[styles.camBar, { paddingBottom: insets.bottom + 20 + (Platform.OS === "ios" ? 60 : 0) }]}>
          <Text style={[type.body(14, FIXED.onDark), { textAlign: "center" }]}>
            {purpose !== "item" ? "Whole shelf in frame" : "One product, fill the frame"}
          </Text>
          <View style={{ flexDirection: "row", gap: space.m, marginTop: space.m }}>
            <View style={{ flex: 1 }}><Button title="Cancel" kind="secondary" onPress={home} testID="camera-cancel" /></View>
            <View style={{ flex: 2 }}><Button title={ready ? (purpose !== "item" ? "Check the room" : "Scan") : "Starting camera…"} disabled={!ready} onPress={() => void shoot(purpose)} /></View>
          </View>
        </View>
      </View>
    );
  }

  const results = query.trim() ? search(list, query).slice(0, 8) : [];

  return (
    <Screen testID={`scan-${mode.k}`}>
      {mode.k === "working" ? (
        <Tile>
          <ActivityIndicator color={t.link} />
          <Body muted>Reading…</Body>
        </Tile>
      ) : null}

      {mode.k === "pick" ? (
        <View style={{ gap: space.s }}>
          {mode.offTopic ? <Body muted>Looks like {mode.offTopic.name.toLowerCase()}.</Body> : null}
          <Heading size={22}>{mode.offTopic ? "Or is it…" : "Is it…"}</Heading>
          {mode.picks.map((c) => (
            <Chip key={c.label} label={c.name} photo={labelPhoto(c.label)} note={c.rows.length > 1 ? "one question" : undefined} onPress={() => choose(c)} />
          ))}
          {mode.picks.length === 0 ? <Body muted>No match. Search below.</Body> : null}
          <Button title="Scan again" kind="secondary" onPress={() => (available ? void openCamera("item") : home())} testID="scan-again" />
        </View>
      ) : null}

      {mode.k === "ask" ? (
        <View style={{ gap: space.s }}>
          <Label>{mode.c.name}</Label>
          <Heading size={22}>{mode.c.ask}</Heading>
          {mode.c.rows.map((slug) => {
            const e = bySlug(slug);
            return e ? (
              <Pressable key={slug} testID={`ask-${slug}`} onPress={() => void open(mode.c, slug)} accessibilityRole="button" style={({ pressed }) => [styles.row, { backgroundColor: surf.card, opacity: pressed ? 0.8 : 1 }]}>
                <Text style={[type.strong(16, t.ink), { flex: 1 }]}>{e.name}</Text>
                <BandPill band={e.band} score={e.score} />
              </Pressable>
            ) : null;
          })}
        </View>
      ) : null}

      {mode.k === "room" ? (() => {
        const r = roomResult(mode.ranked, mode.arrival, mode.ticked);
        const tick = (slug: string) => setMode({ ...mode, ticked: mode.ticked.includes(slug) ? mode.ticked.filter((x) => x !== slug) : [...mode.ticked, slug] });
        return (
          <View style={{ gap: space.s }} testID="room-result">
            {r.top ? (
              <Tile style={{ backgroundColor: t.link }} testID="room-top-swap" onPress={() => openEntry(r.top!.entry.slug)} label={`Top swap: ${r.top.entry.swap}`}>
                <Text style={type.label(t.onLink)}>Top swap · {r.top.entry.name}</Text>
                <Text style={type.strong(17, t.onLink)}>{r.top.entry.swap}</Text>
              </Tile>
            ) : null}
            {r.worth.length ? <SectionTitle>Worth swapping</SectionTitle> : null}
            <View style={{ gap: space.s }} testID="list-worth">
              {r.worth.map((x) => <RoomRow key={x.entry.slug} x={x} />)}
            </View>
            {r.fine.length ? <SectionTitle>Fine as it is</SectionTitle> : null}
            <View style={{ gap: space.s }} testID="list-fine">
              {r.fine.map((x) => <RoomRow key={x.entry.slug} x={x} />)}
            </View>
            {r.seen.length === 0 && !mode.arrival ? <Body muted>No match.</Body> : null}
            {mode.arrival && r.missed.length ? (
              <View style={{ gap: space.s }} testID="arrival-list">
                <SectionTitle>Also here?</SectionTitle>
                {r.missed.map((e) => <TickRow key={e.slug} entry={e} on={mode.ticked.includes(e.slug)} onPress={() => tick(e.slug)} />)}
              </View>
            ) : null}
            <Button title="Check another room" kind="secondary" onPress={() => (available ? void openCamera(mode.arrival ? "arrival" : "room") : home())} />
          </View>
        );
      })() : null}

      {mode.k === "home" ? (
        <View style={{ gap: space.m }}>
          <ScanTarget demo={!available} onPress={() => (available ? void openCamera("item") : showResult("item", DEMO_RESULT))} />
          {error ? <Body>{error}</Body> : null}
          <View style={{ flexDirection: "row", gap: space.m }}>
            <View style={{ flex: 1 }}><Button title="Room check" kind="secondary" testID="room-check" onPress={() => (available ? void openCamera("room") : showResult("room", DEMO_RESULT))} /></View>
            <View style={{ flex: 1 }}><Button title="New kitchen" kind="secondary" testID="arrival-check" onPress={() => (available ? void openCamera("arrival") : showResult("arrival", DEMO_RESULT))} /></View>
          </View>
        </View>
      ) : null}

      {mode.k === "pick" || mode.k === "room" ? (
        <View style={{ gap: space.s }}>
          <TextInput
            testID="scan-search"
            value={query}
            onChangeText={setQuery}
            placeholder="Search the Index…"
            placeholderTextColor={t.muted}
            style={[type.body(16, t.ink), { backgroundColor: surf.card, borderRadius: radius.pill, paddingHorizontal: space.l, minHeight: 48 }]}
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Search the Exposure Index"
          />
          {results.map((e) => (
            <Pressable key={e.slug} onPress={() => { setQuery(""); openEntry(e.slug); }} accessibilityRole="button" style={({ pressed }) => [styles.row, { backgroundColor: surf.card, opacity: pressed ? 0.8 : 1 }]}>
              <Text style={[type.strong(15, t.ink), { flex: 1 }]}>{e.name}</Text>
              <BandPill band={e.band} score={e.score} />
            </Pressable>
          ))}
        </View>
      ) : null}

      {mode.k === "home" && scans.length ? (
        <View style={{ gap: space.s }}>
          <SectionTitle>Recent</SectionTitle>
          {scans.slice(0, 5).map((s) => {
            const e = s.slug ? bySlug(s.slug) : undefined;
            return (
              <Pressable key={`${s.at}-${s.label}`} disabled={!e} onPress={() => e && openEntry(e.slug)} accessibilityRole="button" style={({ pressed }) => [styles.row, { backgroundColor: surf.card, opacity: pressed ? 0.8 : 1 }]}>
                {e ? <Thumb photo={labelPhoto(s.label) ?? rowPhoto(e.slug)} score={e.score} band={e.band} size={44} /> : null}
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={type.strong(15, t.ink)} numberOfLines={1}>{s.name}</Text>
                  {e ? <VerdictPill band={e.band} score={e.score} small /> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : null}

    </Screen>
  );
}

/**
 * Rule 1 — the front page's one job. [APP-DETEMPLATE 2026-10-21] Detoxcellence's own entry, not the studio's camera
 * hero: a shelf label — eyebrow, a left-aligned question, the aisles it reads, one "Scan a product" button. The
 * corner-marked viewfinder stays FatTonic's (design critique 2026-10-21: three health apps opened on one screen).
 */
function ScanTarget({ demo, onPress }: { demo: boolean; onPress: () => void }) {
  const surf = useSurface();
  const t = surf.t;
  // [DX-ROUND-1117] the round look: a photo card, one line, one button — the reader's own product is the picture once
  // the camera is open; before it, the app's sample photo (CC0, credited) stands in.
  return (
    <View style={{ backgroundColor: surf.card, borderRadius: 24, overflow: "hidden" }} testID="scan-card">
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={demo ? "See the demo scan result" : "Open the camera and scan a product"} testID="scan-target">
        <Image source={DEMO_PHOTO} style={{ width: "100%", height: 230 }} resizeMode="cover" accessibilityLabel="A plastic water bottle" />
      </Pressable>
      <View style={{ padding: space.l, gap: space.m }}>
        <Text style={type.display(36, t.ink)}>Point at a product</Text>
        <Text style={type.body(14, t.muted)}>Pans · containers · candles · bottles</Text>
        <Button title={demo ? "See a scan" : "Scan a product"} onPress={onPress} testID="scan-go" />
      </View>
    </View>
  );
}

type Seen = { label: string; name: string; entry: Entry };
/** The room result for the screen. An arrival row missing from a refreshed Index drops the tick list, never the result. */
function roomResult(ranked: Scored[], arrival: boolean, ticked: string[]): { seen: Seen[]; worth: Seen[]; fine: Seen[]; top: Seen | null; missed: Entry[] } {
  if (arrival) {
    try {
      return arrivalCheck(ranked, bySlug, ticked);
    } catch { /* the bundled Index holds every arrival row (scripts/lens.test.mjs); a refreshed copy might not */ }
  }
  return { ...roomCheck(ranked, bySlug), missed: [] };
}

function RoomRow({ x }: { x: Seen }) {
  const t = useTheme();
  const surf = useSurface();
  const sub = x.label === ARRIVAL_LABEL ? null : x.name.toLowerCase();
  return (
    <Pressable testID={`room-${x.entry.slug}`} onPress={() => openEntry(x.entry.slug)} accessibilityRole="button" style={({ pressed }) => [styles.row, { backgroundColor: surf.card, opacity: pressed ? 0.8 : 1 }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.strong(16, t.ink)}>{x.entry.name}</Text>
        {sub ? <Body muted size={12}>{sub}</Body> : null}
        {/* [TRIO-LENS-SOURCE-LINE] every room row: the evidence word + its first cited study and read date */}
        <Text style={type.body(12, t.muted)} testID={`source-line-${x.entry.slug}`}>{sourceLine(x.entry)}</Text>
      </View>
      <BandPill band={x.entry.band} score={x.entry.score} />
    </Pressable>
  );
}

/** One arrival row the camera missed: a tap ticks it into the lists above (screen state only). */
function TickRow({ entry, on, onPress }: { entry: Entry; on: boolean; onPress: () => void }) {
  const t = useTheme();
  const surf = useSurface();
  return (
    <Pressable testID={`tick-${entry.slug}`} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} aria-checked={on} accessibilityLabel={entry.name} style={({ pressed }) => [styles.row, { backgroundColor: surf.card, opacity: pressed ? 0.8 : 1 }]}>
      <View style={[styles.box, { borderColor: on ? t.link : t.muted, backgroundColor: on ? t.link : "transparent" }]}>
        {on ? <Text style={type.strong(14, t.onLink)}>✓</Text> : null}
      </View>
      <Text style={[type.strong(15, t.ink), { flex: 1 }]}>{entry.name}</Text>
    </Pressable>
  );
}

function BackToScan({ onPress, color }: { onPress: () => void; color: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Back to Scan" hitSlop={12} testID="scan-back" style={{ paddingLeft: 8, paddingRight: 8, minHeight: 44, justifyContent: "center" }}>
      <Text style={{ fontSize: 30, lineHeight: 32, color }}>‹</Text>
    </Pressable>
  );
}

/** A9: the confirm tap is made against a picture, not a word — a reference photo of the label sits on the chip. */
function Chip({ label, note, photo, onPress }: { label: string; note?: string; photo?: number; onPress: () => void }) {
  const t = useTheme();
  const surf = useSurface();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.chip, { backgroundColor: pressed ? t.link : surf.card }]}>
      {({ pressed }) => (
        <>
          {photo != null ? <Image source={photo} style={styles.chipImg} testID="chip-photo" accessibilityIgnoresInvertColors /> : null}
          <Text style={[type.strong(17, pressed ? t.onLink : t.ink), { flex: 1 }]}>{label}</Text>
          {note ? <Text style={type.body(12, pressed ? t.onLink : t.muted)}>{note}</Text> : null}
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  camBar: { position: "absolute", left: 0, right: 0, bottom: 0, padding: 16, paddingBottom: Platform.OS === "ios" ? 32 : 20, backgroundColor: "rgba(0,0,0,0.55)" },
  chip: { flexDirection: "row", alignItems: "center", gap: 12, borderRadius: radius.card, padding: 8, paddingRight: 16, minHeight: 56 },
  chipImg: { width: 56, height: 56, borderRadius: 10 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: space.m, borderRadius: radius.card, padding: space.l, minHeight: 52 },
  target: { width: "100%", minHeight: 300, alignItems: "flex-start", borderRadius: radius.card, borderWidth: 2, borderStyle: "dashed", padding: space.l, overflow: "hidden" },
  targetCta: { borderRadius: radius.card, paddingVertical: 14, paddingHorizontal: 22, marginTop: space.m, alignSelf: "stretch", alignItems: "center" },
});
