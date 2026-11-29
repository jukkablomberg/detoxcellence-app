import Svg, { Line, Polygon, Text as SvgText } from "react-native-svg";
import { AXES, CENTRE, innerPoints, markLabel, pts } from "../lib/entry-kit";
import type { Entry } from "../lib/exposures";
import { fonts, useTheme } from "../lib/theme";
import { bandFill } from "./kit";

/**
 * [PORT-detoxcellence-exposure-app] 2026-11-29 — the exposure mark, a picture for every entry (157 of 189 have no
 * photo). The web port's geometry (repo/scripts/mark-svg.cjs): the outer triangle and the three axes (Hazard top,
 * Exposure bottom-left, Persistence bottom-right) in muted hairlines; the inner triangle at value/10 per axis, the band
 * fill at 0.38 opacity with a 2 px stroke; the Detox Score at the centroid in the display face. Every vertex is the
 * row's own number — no product drawing, no hazard pictogram, no warning glyph.
 */
export function ExposureMark({ e, size, score = true }: { e: Entry; size: number; score?: boolean }) {
  const t = useTheme();
  const fill = bandFill(e.band);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100" accessible accessibilityRole="image" accessibilityLabel={markLabel(e)} testID={`mark-${e.slug}`}>
      <Polygon points={pts(AXES)} fill="none" stroke={t.muted} strokeWidth={1} strokeLinejoin="round" />
      {AXES.map((p, i) => <Line key={i} x1={CENTRE.x} y1={CENTRE.y} x2={p.x} y2={p.y} stroke={t.muted} strokeWidth={1} opacity={0.6} />)}
      <Polygon points={pts(innerPoints(e))} fill={fill} fillOpacity={0.38} stroke={fill} strokeWidth={2} strokeLinejoin="round" />
      {score ? <SvgText x={CENTRE.x} y={CENTRE.y + 10} textAnchor="middle" fontFamily={fonts.display} fontSize={30} fill={t.ink}>{String(e.score)}</SvgText> : null}
    </Svg>
  );
}
