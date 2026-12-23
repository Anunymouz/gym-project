import Svg, { Rect } from 'react-native-svg';
import { plates, useColors } from '@/theme';

/** Pairs of plates that fit on the bar. */
export const BAR_HOLDS = 5;
const W = 360;
const H = 92;
const HEIGHTS = [84, 84, 72, 58, 46];
const PLATE = 14;

/** A bar with `pairs` of competition plates on it, and outlines where the rest go. */
export function Barbell({ pairs }: { pairs: number }) {
  const colors = useColors();
  const fills = [...plates.map((p) => p.bg), colors.ink];
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} style={{ marginVertical: 12 }} accessibilityLabel={`A barbell with ${Math.min(pairs, BAR_HOLDS)} of ${BAR_HOLDS} pairs of plates loaded`}>
      <Rect x={4} y={H / 2 - 3} width={W - 8} height={6} rx={3} fill={colors.outline} />
      {[98, W - 98 - 6].map((x) => <Rect key={x} x={x} y={H / 2 - 11} width={6} height={22} rx={2} fill={colors.outline} />)}
      {HEIGHTS.flatMap((h, i) => {
        const left = 98 - (i + 1) * (PLATE + 3);
        return [left, W - left - PLATE].map((x) =>
          i < pairs ? (
            <Rect key={x} x={x} y={(H - h) / 2} width={PLATE} height={h} rx={3} fill={fills[i]} />
          ) : (
            <Rect key={x} x={x + 0.75} y={(H - h) / 2} width={PLATE - 1.5} height={h} rx={3} fill="none" stroke={colors.outline} strokeWidth={1.5} strokeDasharray="4 3" />
          ),
        );
      })}
    </Svg>
  );
}
