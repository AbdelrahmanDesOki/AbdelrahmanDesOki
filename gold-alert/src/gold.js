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
const K_HISTORY = 'gold.history.v1';
const K_ALERTS = 'gold.alerts.v1';
const MAX_POINTS = 3000;
const MIN_GAP_MS = 60 * 1000;

export async function loadHistory() {
  try {
    return JSON.parse((await AsyncStorage.getItem(K_HISTORY)) || '[]');
  } catch {
    return [];
  }
}

export async function addHistoryPoint(usd, t = Date.now()) {
  const h = await loadHistory();
  const last = h[h.length - 1];
  // Keep at most one point per minute.
  if (last && t - last.t < MIN_GAP_MS) h[h.length - 1] = { t, usd };
  else h.push({ t, usd });
  const trimmed = h.slice(-MAX_POINTS);
  await AsyncStorage.setItem(K_HISTORY, JSON.stringify(trimmed));
  return trimmed;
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
