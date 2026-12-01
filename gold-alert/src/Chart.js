import { useMemo } from 'react';
import { Text, View } from 'react-native';
import Svg, { Defs, G, Line, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { fmt, mergeBars, valueIn } from './gold';
import { C } from './theme';

const H = 230;
const AXIS_W = 58; // right-hand price axis
const TIME_H = 18; // bottom time axis
const PAD_T = 10;

const MIN = 60e3;
const BUCKETS = [MIN, 5 * MIN, 15 * MIN, 3600e3, 2 * 3600e3, 4 * 3600e3, 86400e3];

// Candle size for each range, so a full range shows roughly 60–100 candles.
function bucketFor(rangeMs, spanMs) {
  if (rangeMs === 3600e3) return MIN;
  if (rangeMs === 86400e3) return 15 * MIN;
  if (rangeMs === 7 * 86400e3) return 2 * 3600e3;
  return BUCKETS.find((b) => spanMs / b <= 90) || 86400e3;
}

function timeLabel(t, longRange) {
  const d = new Date(t);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (!longRange) return `${hh}:${mm}`;
  return `${d.getDate()}/${d.getMonth() + 1}`;
}

export default function Chart({ bars, unit, rangeMs, mode, width }) {
  const data = useMemo(() => {
    const now = Date.now();
    const start = rangeMs ? now - rangeMs : bars.length ? bars[0].t : now;
    const visible = bars.filter((b) => b.t >= start - MIN);
    const bucket = bucketFor(rangeMs, now - start);
    const candles = mergeBars(visible, bucket).map((b) => ({
      t: b.t,
      o: valueIn(unit, b.o),
      h: valueIn(unit, b.h),
      l: valueIn(unit, b.l),
      c: valueIn(unit, b.c),
    }));
    return { candles, start, end: now, bucket };
  }, [bars, unit, rangeMs]);

  const { candles, start, end, bucket } = data;

  if (candles.length < 1 || (mode === 'line' && candles.length < 2)) {
    return (
      <View style={{ height: H, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: C.muted, textAlign: 'center' }}>
          Collecting prices…{'\n'}The chart fills in while the app is open.
        </Text>
      </View>
    );
  }

  let lo = Math.min(...candles.map((c) => c.l));
  let hi = Math.max(...candles.map((c) => c.h));
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.0005 || 1;
  lo -= pad;
  hi += pad;

  const plotW = width - AXIS_W;
  const plotH = H - PAD_T - TIME_H;
  // Time runs across the whole range, so a short history sits on the right like a real chart.
  const span = Math.max(end - start, bucket);
  const x = (t) => ((t - start) / span) * plotW;
  const y = (v) => PAD_T + (1 - (v - lo) / (hi - lo)) * plotH;
  const slotW = Math.max(1, (bucket / span) * plotW);
  const bodyW = Math.max(1.5, Math.min(14, slotW * 0.7));

  const first = candles[0];
  const last = candles[candles.length - 1];
  const up = last.c >= first.o;
  const trend = up ? C.up : C.down;
  const lastY = y(last.c);

  const gridVals = [0, 0.25, 0.5, 0.75, 1].map((f) => lo + (hi - lo) * f);
  const longRange = end - start > 2 * 86400e3;
  const timeTicks = [0.08, 0.36, 0.64, 0.92].map((f) => start + span * f);

  let line = '';
  let area = '';
  if (mode === 'line') {
    const pts = candles.map((c) => [x(c.t + bucket / 2), y(c.c)]);
    line = pts.map(([px, py], i) => `${i ? 'L' : 'M'}${px.toFixed(1)},${py.toFixed(1)}`).join(' ');
    const bottom = PAD_T + plotH;
    area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${bottom} L${pts[0][0].toFixed(1)},${bottom} Z`;
  }

  return (
    <Svg width={width} height={H}>
      <Defs>
        <LinearGradient id="fill" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={trend} stopOpacity="0.3" />
          <Stop offset="1" stopColor={trend} stopOpacity="0" />
        </LinearGradient>
      </Defs>

      {/* grid + price axis */}
      {gridVals.map((v, i) => (
        <G key={i}>
          <Line x1={0} x2={plotW} y1={y(v)} y2={y(v)} stroke={C.grid} strokeWidth="1" />
          {Math.abs(y(v) - lastY) > 12 && (
            <SvgText x={width - 4} y={y(v) + 4} fill={C.muted} fontSize="10" textAnchor="end">
              {fmt(unit, v)}
            </SvgText>
          )}
        </G>
      ))}

      {/* time axis */}
      {timeTicks.map((t, i) => (
        <SvgText key={i} x={x(t)} y={H - 4} fill={C.muted} fontSize="10" textAnchor="middle">
          {timeLabel(t, longRange)}
        </SvgText>
      ))}

      {mode === 'line' ? (
        <G>
          <Path d={area} fill="url(#fill)" />
          <Path d={line} stroke={trend} strokeWidth="2" fill="none" strokeLinejoin="round" />
        </G>
      ) : (
        candles.map((c) => {
          const cx = x(c.t + bucket / 2);
          const col = c.c >= c.o ? C.up : C.down;
          const top = y(Math.max(c.o, c.c));
          const bodyH = Math.max(1, Math.abs(y(c.o) - y(c.c)));
          return (
            <G key={c.t}>
              <Line x1={cx} x2={cx} y1={y(c.h)} y2={y(c.l)} stroke={col} strokeWidth="1" />
              <Rect x={cx - bodyW / 2} y={top} width={bodyW} height={bodyH} fill={col} />
            </G>
          );
        })
      )}

      {/* last price line + tag */}
      <Line x1={0} x2={plotW} y1={lastY} y2={lastY} stroke={trend} strokeWidth="1" strokeDasharray="3,3" />
      <Rect x={plotW + 2} y={lastY - 9} width={AXIS_W - 2} height={18} rx={3} fill={trend} />
      <SvgText x={width - 4} y={lastY + 4} fill="#FFFFFF" fontSize="10" fontWeight="bold" textAnchor="end">
        {fmt(unit, last.c)}
      </SvgText>
    </Svg>
  );
}
