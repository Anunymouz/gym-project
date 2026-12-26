import { View } from 'react-native';
import Svg, { Line } from 'react-native-svg';

/** Four strokes and one across, a little uneven like chalk on a gym wall. */
const STROKES = [
  [6, 5, 5, 31], [13, 4, 13.5, 30], [20.5, 5.5, 20, 31.5], [27.5, 4, 28, 30], [1, 25, 33, 10],
] as const;

/** The goal in tally marks: a stroke for each day, filled in as they're trained. */
export function Tally({ goal, done, color, rest, size = 34 }: { goal: number; done: number; color: string; rest: string; size?: number }) {
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${done} of ${goal} days trained`} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: size * 0.3 }}>
      {Array.from({ length: Math.ceil(goal / 5) }, (_, g) => (
        <Svg key={g} width={size} height={size} viewBox="0 0 34 36">
          {STROKES.slice(0, goal - g * 5).map(([x1, y1, x2, y2], i) => {
            const on = g * 5 + i < done;
            return <Line key={i} x1={x1} y1={y1} x2={x2} y2={y2} stroke={on ? color : rest} strokeWidth={on ? 3.6 : 2} strokeLinecap="round" />;
          })}
        </Svg>
      ))}
    </View>
  );
}
