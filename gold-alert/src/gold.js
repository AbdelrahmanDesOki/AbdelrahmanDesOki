import AsyncStorage from '@react-native-async-storage/async-storage';

// The Omani Rial is pegged to the US Dollar: 1 OMR = 2.6008 USD.
export const USD_TO_OMR = 0.3845;
export const GRAMS_PER_OUNCE = 31.1034768;

export const KARATS = [
  { key: 'k24', label: '24K', purity: 1.0 },
  { key: 'k21', label: '21K', purity: 0.875 },
  { key: 'k18', label: '18K', purity: 0.75 },
];

// Units the user can set an alert on.
export const UNITS = [
  { key: 'usd_oz', label: 'USD / oz', short: '$/oz', decimals: 2 },
  { key: 'k24', label: '24K OMR / g', short: '24K', decimals: 3 },
  { key: 'k21', label: '21K OMR / g', short: '21K', decimals: 3 },
  { key: 'k18', label: '18K OMR / g', short: '18K', decimals: 3 },
];

export function gramOmr(usdPerOunce, purity) {
  return (usdPerOunce / GRAMS_PER_OUNCE) * purity * USD_TO_OMR;
}

export function valueIn(unitKey, usdPerOunce) {
  if (unitKey === 'usd_oz') return usdPerOunce;
  const k = KARATS.find((x) => x.key === unitKey);
  return gramOmr(usdPerOunce, k.purity);
}

export function fmt(unitKey, v) {
  const u = UNITS.find((x) => x.key === unitKey);
  if (v == null || isNaN(v)) return '—';
  return v.toLocaleString('en-US', {
    minimumFractionDigits: u.decimals,
    maximumFractionDigits: u.decimals,
  });
}

async function getJson(url) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

// Free sources, no API key needed. The first one that answers wins.
const SOURCES = [
  async () => {
    const j = await getJson('https://api.gold-api.com/price/XAU');
    return Number(j.price);
  },
  async () => {
    const j = await getJson('https://data-asg.goldprice.org/dbXRates/USD');
    return Number(j.items[0].xauPrice);
  },
];

/** Returns the spot price of gold in USD per troy ounce. */
export async function fetchSpotUsd() {
  let lastErr;
  for (const src of SOURCES) {
    try {
      const p = await src();
      if (p > 0 && isFinite(p)) return p;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('No price source answered');
}

// ---------- storage ----------
// Prices are stored as OHLC bars in USD/oz: { t, o, h, l, c }.
// The last 24 hours keep 1-minute bars; older data is merged into 15-minute bars.
const K_BARS = 'gold.bars.v1';
const K_OLD_HISTORY = 'gold.history.v1';
const K_ALERTS = 'gold.alerts.v1';
const MIN = 60e3;
const FINE_WINDOW = 24 * 3600e3;
const COARSE = 15 * MIN;
const MAX_BARS = 6000;

const r2 = (v) => Math.round(v * 100) / 100;

export function mergeBars(bars, bucketMs) {
  const out = [];
  for (const b of bars) {
    const t = Math.floor(b.t / bucketMs) * bucketMs;
    const last = out[out.length - 1];
    if (last && last.t === t) {
      last.h = Math.max(last.h, b.h);
      last.l = Math.min(last.l, b.l);
      last.c = b.c;
    } else {
      out.push({ t, o: b.o, h: b.h, l: b.l, c: b.c });
    }
  }
  return out;
}

function compact(bars, now) {
  const cutoff = now - FINE_WINDOW;
  const old = bars.filter((b) => b.t < cutoff);
  const fresh = bars.filter((b) => b.t >= cutoff);
  return [...mergeBars(old, COARSE), ...fresh].slice(-MAX_BARS);
}

export async function loadHistory() {
  try {
    const raw = await AsyncStorage.getItem(K_BARS);
    if (raw) return JSON.parse(raw);
    // One-time migration from the first version's single-price points.
    const old = JSON.parse((await AsyncStorage.getItem(K_OLD_HISTORY)) || '[]');
    return old.map((p) => ({ t: Math.floor(p.t / MIN) * MIN, o: p.usd, h: p.usd, l: p.usd, c: p.usd }));
  } catch {
    return [];
  }
}

export async function addHistoryPoint(usd, now = Date.now()) {
  const p = r2(usd);
  const t = Math.floor(now / MIN) * MIN;
  let bars = await loadHistory();
  const last = bars[bars.length - 1];
  if (last && last.t === t) {
    last.h = Math.max(last.h, p);
    last.l = Math.min(last.l, p);
    last.c = p;
  } else {
    bars.push({ t, o: p, h: p, l: p, c: p });
  }
  // Compacting rewrites the whole list, so only do it when a new hour starts.
  if (!last || Math.floor(last.t / 3600e3) !== Math.floor(t / 3600e3)) bars = compact(bars, now);
  await AsyncStorage.setItem(K_BARS, JSON.stringify(bars));
  return bars;
}

export async function loadAlerts() {
  try {
    return JSON.parse((await AsyncStorage.getItem(K_ALERTS)) || '[]');
  } catch {
    return [];
  }
}

export async function saveAlerts(alerts) {
  await AsyncStorage.setItem(K_ALERTS, JSON.stringify(alerts));
}
