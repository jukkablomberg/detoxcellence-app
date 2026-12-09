import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Image, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { bySlug, entryUrl, hasSwap, INPUTS, isPFAS, useIndex, type Entry } from "../../../../src/lib/exposures";
import { sourceLine } from "../../../../src/lib/source-line";
import { sisterLine } from "../../../../modules/health-camera/sister-lines";
import { space, type, useTheme } from "../../../../src/lib/theme";
import { openEntry, openRoom, openVermiculite, openWaterFilter, scanHome } from "../../../../src/lib/nav";
import { Body, Button, Screen } from "../../../../src/ui/primitives";
import { ActionRow, Caption, Card, Expander, FeatureGrid, InfoCard, LinkRows, ScoreFigure, StatTiles, Thumb, VerdictPill, ZoneBar, useSurface } from "../../../../src/ui/kit";
import { ExposureMark } from "../../../../src/ui/mark";
import { CORRECT_ROWS, correctMail, features, provenanceLine, relatedFor, shareText } from "../../../../src/lib/entry-kit";
import { shareRecord, ShareButton } from "../../../../src/studio/share";
import { symbolName } from "../../../../src/studio/icons";
import { useStudioTheme } from "../../../../src/lib/chrome";
import { rowPhoto } from "../../../../src/lib/photos";
import { readDone, toggleDone } from "../../../../src/lib/swaps-done";

/**
 * One entry page per Index row (docs/scan-flow.md rule 3 — reached the same way from everywhere: the Index, the
 * Home Check's rooms, a reminder, a scan or the room check). [BC-APP-NAV-EVERYWHERE] 2026-10-31: a SHARED route under
 * every tab group (app/(tabs)/(scan,index,score,swaps)/exposure/[slug].tsx), so it opens inside the current tab's
 * stack and the tab bar stays; it ends with Scan another (rule 4).
 * [BC-APP-LESS-TEXT] 10-31: score, band, swap, the guidance steps when the record has them, the note, the studies
 * (one line each) and the sources — no arithmetic table, no "how the score is built" prose, no disclaimer line.
 * [DX-APP-INAPP-1106] § 8.7 (Jukka 11-06: "we don't want the user to go to external website"): studies, sources and
 * the sister line print as plain text (DOI/PMID selectable); the detoxcellence.com ↗ line left — the site is in
 * Settings › Credits & data.
 * [DX-ROUND-1117] verdict first (FatTonic's food page): the row's photo, its name, the band pill and the Detox Score; the
 * zone bar 0–100 in the site's five bands; the three inputs as tiles; the evidence grade + study count (EWG teardown EH-1:
 * exposure, not just hazard); the swap with a Done tick (Detox Me DM-1); the note, studies and sources folded under
 * "Why this score" (closed by default).
 * [PORT-detoxcellence-exposure-app] 2026-11-29 (opportunities/strategies/detoxcellence.md § 2026-11-26, cells PT-01 PT-04):
 * the SaunaHash record anatomy in this skin — every entry gets a picture (the photo, else the exposure mark), an action
 * row (Share · Swap done · <Room>), "In the Index" (six field facts), "More in <room>" (six others, highest burden
 * first), "Help keep it right" (mailto rows, name + slug only) with the one provenance line, and the header share glyph.
 * The share is the record's public page with ?s=app; its card is the site's og/exposures/<slug>.png. No study / DOI
 * button (§ 8.7), no outcome or health words. Order: picture · score · actions · swap · guidance · special button ·
 * In the Index · More in <room> · sister line · Why this score · Help keep it right · Scan another.
 */
export default function ExposureScreen() {
  useIndex();
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const e = slug ? bySlug(slug) : undefined;
  if (!e) {
    return (
      <Screen>
        <Stack.Screen options={{ title: "Not found" }} />
        <Body muted>—</Body>
      </Screen>
    );
  }
  return <EntryPage e={e} />;
}

function EntryPage({ e }: { e: Entry }) {
  const t = useTheme();
  const s = useSurface();
  const studio = useStudioTheme();
  const { doc, list } = useIndex();
  const related = relatedFor(e, list);
  const share = () => void shareRecord({ url: entryUrl(e.slug), title: e.name, text: shareText(e) });
  const mail = (what: string) => () => void Linking.openURL(correctMail(e, what)).catch(() => {});
  const sister = sisterLine("detoxcellence", e.slug); // [HT-SISTER-LINES] the one sister app that reads the same thing
  const photo = rowPhoto(e.slug);
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => void readDone().then(setDone), []);
  const isDone = done.includes(e.slug);
  return (
    <Screen testID={`entry-${e.slug}`}>
      <Stack.Screen options={{ title: e.room, headerRight: () => <ShareButton theme={studio} label={`Share ${e.name}`} record={{ url: entryUrl(e.slug), title: e.name, text: shareText(e) }} /> }} />
      {photo != null ? <Image source={photo} style={{ width: "100%", height: 190, borderRadius: 20 }} resizeMode="cover" accessibilityIgnoresInvertColors testID="entry-photo" /> : (
        <View testID="entry-mark" style={{ height: 190, borderRadius: 20, backgroundColor: s.card, alignItems: "center", justifyContent: "center" }}>
          <ExposureMark e={e} size={180} />
        </View>
      )}

      <Card testID="entry-score" style={{ gap: space.m }}>
        <View style={{ flexDirection: "row", gap: space.m, alignItems: "flex-start" }}>
          <View style={{ flex: 1, gap: space.s }}>
            <Text accessibilityRole="header" style={type.heading(22, t.ink)}>{e.name}</Text>
            <VerdictPill band={e.band} />
          </View>
          <ScoreFigure score={e.score} band={e.band} />
        </View>
        <ZoneBar score={e.score} band={e.band} />
        <StatTiles items={INPUTS.map(([k, label]) => ({ label: { hazard: "Hazard", exposure: "Exposure", persistence: "Persistence" }[k], value: `${e[k]}/10` }))} />
        {/* [TRIO-LENS-SOURCE-LINE] the evidence word + the first cited study and its read date (src/lib/source-line.ts) */}
        <Text style={type.body(13, t.muted)} selectable testID="source-line">{sourceLine(e, { count: true })}</Text>
      </Card>

      <ActionRow items={[
        { icon: symbolName("share"), label: "Share", onPress: share, primary: true, testID: "act-share" },
        ...(hasSwap(e) ? [{ icon: symbolName("checked"), label: isDone ? "Done ✓" : "Swap done", on: isDone, onPress: async () => setDone(await toggleDone(e.slug)), testID: "act-done" }] : []),
        { icon: symbolName("home"), label: e.room, onPress: () => openRoom(e.room), testID: "act-room" },
      ]} />

      {hasSwap(e) ? (
        <Card testID="entry-swap" style={{ backgroundColor: t.link }}>
          <Text style={type.label(t.onLink)}>Swap to</Text>
          <View style={{ flexDirection: "row", alignItems: "center", gap: space.m }}>
            <Text style={[type.strong(17, t.onLink), { flex: 1 }]}>{e.swap}</Text>
            <Pressable testID={`done-${e.slug}`} onPress={async () => setDone(await toggleDone(e.slug))} accessibilityRole="checkbox" accessibilityState={{ checked: isDone }} accessibilityLabel={`Done: ${e.swap}`} hitSlop={10} style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 2, borderColor: t.onLink, backgroundColor: isDone ? t.onLink : "transparent", alignItems: "center", justifyContent: "center" }}>
              {isDone ? <Text style={type.strong(15, t.link)}>✓</Text> : null}
            </Pressable>
          </View>
        </Card>
      ) : null}

      {e.guidance?.steps?.length ? (
        <Card testID="entry-guidance">
          <Text style={type.label(t.muted)}>{e.guidance.title}</Text>
          {e.guidance.steps.map((st, i) => (
            <View key={i} style={{ flexDirection: "row", gap: space.s }}>
              <Text style={[type.strong(14, t.link), { width: 18 }]}>{i + 1}</Text>
              <Body size={14} style={{ flex: 1 }}>{st}</Body>
            </View>
          ))}
        </Card>
      ) : null}

      {e.slug === "vermiculite-attic-insulation-asbestos" ? (
        <Button title="Compare with EPA's photos" onPress={openVermiculite} testID="entry-vermiculite" />
      ) : e.room === "Water" && isPFAS(e) ? (
        <Button title="Is my filter certified?" onPress={openWaterFilter} testID="entry-filter" />
      ) : null}

      <InfoCard title="In the Index" testID="entry-features">
        <FeatureGrid items={features(e)} />
      </InfoCard>

      {related.length ? (
        <View testID="entry-related" style={{ gap: space.s }}>
          <Caption>{`More in ${e.room}`}</Caption>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.m, paddingRight: space.l }}>
            {related.map((x) => (
              <Pressable key={x.slug} testID={`related-${x.slug}`} onPress={() => openEntry(x.slug)} accessibilityRole="button" accessibilityLabel={`${x.name}, Detox Score ${x.score}, ${x.band}`} style={({ pressed }) => ({ width: 150, backgroundColor: s.card, borderRadius: 20, padding: space.m, gap: space.s, opacity: pressed ? 0.85 : 1 })}>
                {rowPhoto(x.slug) != null ? <Thumb photo={rowPhoto(x.slug)} score={x.score} band={x.band} size={40} /> : <ExposureMark e={x} size={40} score={false} />}
                <Text style={type.strong(14, t.ink)} numberOfLines={1}>{x.name}</Text>
                <VerdictPill band={x.band} score={x.score} small />
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {sister ? (
        <View testID="sister-line"><Body muted size={14}>{sister.text}</Body></View>
      ) : null}

      <Expander title="Why this score" testID="entry-why">
        <Body size={14}>{e.note}</Body>
        {(e.studies ?? []).map((st, i) => (
          <View key={i} style={{ gap: 2 }}>
            <Body size={14}>{st.claim}</Body>
            <Text style={type.body(12, t.muted)} selectable>{st.doi ? `doi:${st.doi}` : `PMID ${st.pmid}`}</Text>
          </View>
        ))}
        {(e.sources ?? []).map((so, i) => (
          <Text key={`s${i}`} style={type.body(13, t.muted)}>{so.name}</Text>
        ))}
      </Expander>

      <InfoCard title="Help keep it right" testID="entry-correct">
        <LinkRows rows={CORRECT_ROWS.map(([label, what]) => ({ label, onPress: mail(what), testID: `correct-${what.replace(/ /g, "-")}` }))} />
        <Text style={type.body(12, t.muted)}>{provenanceLine(doc)}</Text>
      </InfoCard>

      <Button title="Scan another" kind="secondary" onPress={() => scanHome(true)} testID="scan-another" />
    </Screen>
  );
}
