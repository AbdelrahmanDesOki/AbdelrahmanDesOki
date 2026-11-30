import { useMemo } from 'react';
import { Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Line, Path, Stop, Text as SvgText } from 'react-native-svg';
import { fmt, valueIn } from './gold';
import { C } from './theme';

const H = 180;
const PAD = { l: 8, r: 52, t: 12, b: 12 };

export default function Chart({ history, unit, rangeMs, width }) {
  const pts = useMemo(() => {
    const since = rangeMs ? Date.now() - rangeMs : 0;
    return history
      .filter((p) => p.t >= since)
      .map((p) => ({ t: p.t, v: valueIn(unit, p.usd) }));
  }, [history, unit, rangeMs]);

  if (pts.length < 2) {
    return (
      <View style={{ height: H, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: C.muted, textAlign: 'center' }}>
          Collecting prices…{'\n'}The chart fills in as the app checks the price.
        </Text>
      </View>
    );
  }

  const t0 = pts[0].t;
  const t1 = pts[pts.length - 1].t;
  let lo = Math.min(...pts.map((p) => p.v));
  let hi = Math.max(...pts.map((p) => p.v));
  if (hi - lo < 1e-9) {
    hi += Math.abs(hi) * 0.001 || 1;
    lo -= Math.abs(lo) * 0.001 || 1;
  }
  const w = width - PAD.l - PAD.r;
  const h = H - PAD.t - PAD.b;
  const x = (t) => PAD.l + ((t - t0) / Math.max(1, t1 - t0)) * w;
  const y = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * h;

  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(t1).toFixed(1)},${PAD.t + h} L${x(t0).toFixed(1)},${PAD.t + h} Z`;
  const up = pts[pts.length - 1].v >= pts[0].v;
  const stroke = up ? C.gold : C.down;

  return (
    <Svg width={width} height={H}>
      <Defs>
        <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={stroke} stopOpacity="0.35" />
          <Stop offset="1" stopColor={stroke} stopOpacity="0" />
        </LinearGradient>
      </Defs>
      {[hi, (hi + lo) / 2, lo].map((v, i) => (
        <Line key={i} x1={PAD.l} x2={PAD.l + w} y1={y(v)} y2={y(v)} stroke={C.grid} strokeWidth="1" />
      ))}
      <Path d={area} fill="url(#fill)" />
      <Path d={line} stroke={stroke} strokeWidth="2" fill="none" strokeLinejoin="round" />
      {[hi, (hi + lo) / 2, lo].map((v, i) => (
        <SvgText key={i} x={width - 4} y={y(v) + 4} fill={C.muted} fontSize="10" textAnchor="end">
          {fmt(unit, v)}
        </SvgText>
      ))}
    </Svg>
  );
}
