import './src/monitor'; // defines the background task before anything else runs
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, AppState, Keyboard, Pressable, RefreshControl, ScrollView,
  StyleSheet, Text, TextInput, View, useWindowDimensions,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import Chart from './src/Chart';
import {
  KARATS, UNITS, USD_TO_OMR, fmt, gramOmr, loadAlerts, loadHistory, saveAlerts, valueIn,
} from './src/gold';
import { checkPrice, registerBackground, setupNotifications } from './src/monitor';
import { C } from './src/theme';

const FOREGROUND_POLL_MS = 60 * 1000;
const RANGES = [
  { key: '1H', ms: 3600e3 },
  { key: '1D', ms: 86400e3 },
  { key: '1W', ms: 7 * 86400e3 },
  { key: 'All', ms: 0 },
];

function Chip({ label, active, onPress }) {
  return (
    <Pressable onPress={onPress} style={[s.chip, active && s.chipOn]}>
      <Text style={[s.chipTxt, active && s.chipTxtOn]}>{label}</Text>
    </Pressable>
  );
}

function timeAgo(t) {
  if (!t) return '';
  const sec = Math.round((Date.now() - t) / 1000);
  if (sec < 60) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)} min ago`;
  return new Date(t).toLocaleString();
}

function Main() {
  const { width } = useWindowDimensions();
  const [usd, setUsd] = useState(null);
  const [updated, setUpdated] = useState(null);
  const [history, setHistory] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [chartUnit, setChartUnit] = useState('k21');
  const [range, setRange] = useState('1D');
  const [target, setTarget] = useState('');
  const [alertUnit, setAlertUnit] = useState('k21');
  const [bgOk, setBgOk] = useState(true);
  const busy = useRef(false);

  const refresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    try {
      const r = await checkPrice();
      setUsd(r.usd);
      setHistory(r.history);
      setAlerts(r.alerts);
      setUpdated(Date.now());
      setError(null);
    } catch {
      setError('Could not reach the price service. Pull down to retry.');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    (async () => {
      const h = await loadHistory();
      setHistory(h);
      if (h.length) {
        setUsd(h[h.length - 1].usd);
        setUpdated(h[h.length - 1].t);
      }
      setAlerts(await loadAlerts());
      await setupNotifications().catch(() => false);
      setBgOk(await registerBackground());
      refresh();
    })();
    const id = setInterval(refresh, FOREGROUND_POLL_MS);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && refresh());
    return () => { clearInterval(id); sub.remove(); };
  }, [refresh]);

  // Change over the last 24h, using the oldest stored point within that window.
  const dayAgo = history.find((p) => p.t >= Date.now() - 86400e3);
  const change = usd && dayAgo && dayAgo.t < (updated || 0) ? ((usd - dayAgo.usd) / dayAgo.usd) * 100 : null;

  const addAlert = async () => {
    const v = parseFloat(target.replace(',', '.'));
    if (!(v > 0) || !usd) return;
    const now = valueIn(alertUnit, usd);
    const a = {
      id: String(Date.now()),
      unit: alertUnit,
      target: v,
      direction: v >= now ? 'above' : 'below',
      active: true,
      createdAt: Date.now(),
    };
    const next = [a, ...alerts];
    setAlerts(next);
    await saveAlerts(next);
    setTarget('');
    Keyboard.dismiss();
  };

  const updateAlerts = async (fn) => {
    const next = fn(await loadAlerts());
    setAlerts(next);
    await saveAlerts(next);
  };
  const removeAlert = (id) => updateAlerts((l) => l.filter((a) => a.id !== id));
  const toggleAlert = (id) => updateAlerts((l) => l.map((a) => {
    if (a.id !== id) return a;
    if (a.active) return { ...a, active: false };
    // Re-arming: work out the direction again from today's price.
    const now = usd ? valueIn(a.unit, usd) : a.target;
    return { ...a, active: true, firedAt: null, direction: a.target >= now ? 'above' : 'below' };
  }));

  const chartW = width - 32 - 32;
  const rangeMs = RANGES.find((r) => r.key === range).ms;
  const unitObj = UNITS.find((u) => u.key === alertUnit);

  return (
    <SafeAreaView style={s.root} edges={['top']}>
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={loading && !!usd} onRefresh={refresh} tintColor={C.gold} />}
      >
        <View style={s.header}>
          <Text style={s.title}>Gold</Text>
          <Text style={s.updated}>
            {loading && !usd ? 'Loading…' : updated ? `Updated ${timeAgo(updated)}` : ''}
          </Text>
        </View>

        {/* Ounce in USD */}
        <View style={[s.card, s.hero]}>
          <Text style={s.label}>Spot price · 1 troy ounce</Text>
          {usd ? (
            <View style={s.row}>
              <Text style={s.heroPrice}>${fmt('usd_oz', usd)}</Text>
              {change != null && (
                <Text style={[s.change, { color: change >= 0 ? C.up : C.down }]}>
                  {change >= 0 ? '▲' : '▼'} {Math.abs(change).toFixed(2)}%
                </Text>
              )}
            </View>
          ) : (
            <ActivityIndicator color={C.gold} style={{ marginVertical: 14, alignSelf: 'flex-start' }} />
          )}
          {error && <Text style={s.error}>{error}</Text>}
        </View>

        {/* Gram in OMR */}
        <Text style={s.section}>Per gram in OMR</Text>
        <View style={s.grid}>
          {KARATS.map((k) => (
            <View key={k.key} style={[s.card, s.karat]}>
              <Text style={s.karatLabel}>{k.label}</Text>
              <Text style={s.karatPrice}>{usd ? gramOmr(usd, k.purity).toFixed(3) : '—'}</Text>
              <Text style={s.omr}>OMR</Text>
            </View>
          ))}
        </View>

        {/* Chart */}
        <View style={s.card}>
          <View style={[s.row, { justifyContent: 'space-between', marginBottom: 10 }]}>
            <View style={s.row}>
              {UNITS.map((u) => (
                <Chip key={u.key} label={u.short} active={chartUnit === u.key} onPress={() => setChartUnit(u.key)} />
              ))}
            </View>
          </View>
          <Chart history={history} unit={chartUnit} rangeMs={rangeMs} width={chartW} />
          <View style={[s.row, { justifyContent: 'center', marginTop: 8 }]}>
            {RANGES.map((r) => (
              <Chip key={r.key} label={r.key} active={range === r.key} onPress={() => setRange(r.key)} />
            ))}
          </View>
        </View>

        {/* Alerts */}
        <Text style={s.section}>Price alerts</Text>
        <View style={s.card}>
          <View style={s.row}>
            {UNITS.map((u) => (
              <Chip key={u.key} label={u.short} active={alertUnit === u.key} onPress={() => setAlertUnit(u.key)} />
            ))}
          </View>
          <View style={[s.row, { marginTop: 12, flexWrap: 'nowrap' }]}>
            <TextInput
              style={s.input}
              value={target}
              onChangeText={setTarget}
              placeholder={usd ? `e.g. ${fmt(alertUnit, valueIn(alertUnit, usd))}` : 'Target price'}
              placeholderTextColor={C.muted}
              keyboardType="decimal-pad"
              returnKeyType="done"
              onSubmitEditing={addAlert}
            />
            <Pressable style={[s.addBtn, !usd && { opacity: 0.4 }]} onPress={addAlert} disabled={!usd}>
              <Text style={s.addTxt}>Add</Text>
            </Pressable>
          </View>
          <Text style={s.hint}>
            You'll be notified when {unitObj.label} reaches this value, going up or down.
          </Text>

          {alerts.length === 0 && <Text style={[s.hint, { marginTop: 14 }]}>No alerts yet.</Text>}
          {alerts.map((a) => {
            const u = UNITS.find((x) => x.key === a.unit);
            return (
              <View key={a.id} style={[s.alertRow, !a.active && { opacity: 0.55 }]}>
                <Text style={[s.arrow, { color: a.direction === 'above' ? C.up : C.down }]}>
                  {a.direction === 'above' ? '▲' : '▼'}
                </Text>
                <View style={{ flex: 1 }}>
                  <Text style={s.alertVal}>{fmt(a.unit, a.target)} <Text style={s.alertUnit}>{u.label}</Text></Text>
                  <Text style={s.alertSub}>
                    {a.firedAt ? `Triggered ${timeAgo(a.firedAt)}` : a.active
                      ? `When it ${a.direction === 'above' ? 'rises to' : 'falls to'} this` : 'Paused'}
                  </Text>
                </View>
                <Pressable onPress={() => toggleAlert(a.id)} hitSlop={8} style={s.smallBtn}>
                  <Text style={s.smallTxt}>{a.active ? 'Pause' : 'Re-arm'}</Text>
                </Pressable>
                <Pressable onPress={() => removeAlert(a.id)} hitSlop={8} style={s.smallBtn}>
                  <Text style={[s.smallTxt, { color: C.down }]}>✕</Text>
                </Pressable>
              </View>
            );
          })}
        </View>

        <Text style={s.footer}>
          Checks every minute while open{bgOk ? ', and about every 15 min in the background (the phone decides the exact timing)' : '. Background checks are not available on this device'}.
          {'\n'}OMR at the fixed peg 1 USD = {USD_TO_OMR} OMR. Spot prices exclude making charges.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <Main />
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  scroll: { padding: 16, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14 },
  title: { color: C.text, fontSize: 30, fontWeight: '700' },
  updated: { color: C.muted, fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
  card: { backgroundColor: C.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: C.border, marginBottom: 12 },
  hero: { borderColor: C.goldDim },
  label: { color: C.muted, fontSize: 13 },
  heroPrice: { color: C.gold, fontSize: 38, fontWeight: '700', marginTop: 4, marginRight: 12, fontVariant: ['tabular-nums'] },
  change: { fontSize: 15, fontWeight: '600', marginTop: 10 },
  error: { color: C.down, marginTop: 8, fontSize: 13 },
  section: { color: C.muted, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.8, marginTop: 8, marginBottom: 8 },
  grid: { flexDirection: 'row', gap: 10 },
  karat: { flex: 1, paddingVertical: 14, paddingHorizontal: 10, alignItems: 'center' },
  karatLabel: { color: C.gold, fontSize: 14, fontWeight: '700' },
  karatPrice: { color: C.text, fontSize: 20, fontWeight: '700', marginTop: 6, fontVariant: ['tabular-nums'] },
  omr: { color: C.muted, fontSize: 11, marginTop: 2 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: C.cardHi, marginRight: 6, marginBottom: 4 },
  chipOn: { backgroundColor: C.gold },
  chipTxt: { color: C.muted, fontSize: 13, fontWeight: '600' },
  chipTxtOn: { color: '#1A1408' },
  input: { flex: 1, minWidth: 0, backgroundColor: C.cardHi, color: C.text, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 17, marginRight: 10 },
  addBtn: { backgroundColor: C.gold, borderRadius: 12, paddingHorizontal: 20, paddingVertical: 12 },
  addTxt: { color: '#1A1408', fontWeight: '700', fontSize: 16 },
  hint: { color: C.muted, fontSize: 12, marginTop: 8 },
  alertRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.border, marginTop: 12 },
  arrow: { fontSize: 16, width: 26 },
  alertVal: { color: C.text, fontSize: 17, fontWeight: '600', fontVariant: ['tabular-nums'] },
  alertUnit: { color: C.muted, fontSize: 13, fontWeight: '400' },
  alertSub: { color: C.muted, fontSize: 12, marginTop: 2 },
  smallBtn: { paddingHorizontal: 8, paddingVertical: 4 },
  smallTxt: { color: C.gold, fontSize: 13, fontWeight: '600' },
  footer: { color: C.muted, fontSize: 11, textAlign: 'center', marginTop: 8, lineHeight: 16 },
});
