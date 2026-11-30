import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import * as BackgroundTask from 'expo-background-task';
import { Platform } from 'react-native';
import {
  UNITS, addHistoryPoint, fetchSpotUsd, fmt, loadAlerts, saveAlerts, valueIn,
} from './gold';

export const TASK_NAME = 'gold-price-check';
const CHANNEL_ID = 'gold-alerts';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/**
 * Fetches the price, records it, and fires a notification for every
 * active alert whose target has been reached. A fired alert is switched off
 * so it does not notify again.
 */
export async function checkPrice() {
  const usd = await fetchSpotUsd();
  const history = await addHistoryPoint(usd);
  const alerts = await loadAlerts();
  let changed = false;

  for (const a of alerts) {
    if (!a.active) continue;
    const now = valueIn(a.unit, usd);
    const hit = a.direction === 'above' ? now >= a.target : now <= a.target;
    if (!hit) continue;
    a.active = false;
    a.firedAt = Date.now();
    changed = true;
    const u = UNITS.find((x) => x.key === a.unit);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: `Gold ${a.direction === 'above' ? 'rose to' : 'fell to'} ${fmt(a.unit, a.target)} ${u.label}`,
        body: `Now ${fmt(a.unit, now)} ${u.label} · $${fmt('usd_oz', usd)}/oz`,
        sound: true,
      },
      trigger: Platform.OS === 'android' ? { channelId: CHANNEL_ID } : null,
    });
  }
  if (changed) await saveAlerts(alerts);
  return { usd, history, alerts };
}

// Must be defined at module scope so it exists when the OS wakes the app.
TaskManager.defineTask(TASK_NAME, async () => {
  try {
    await checkPrice();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function setupNotifications() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'Gold price alerts',
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
    });
  }
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  const req = await Notifications.requestPermissionsAsync();
  return req.granted;
}

export async function registerBackground() {
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status !== BackgroundTask.BackgroundTaskStatus.Available) return false;
    if (!(await TaskManager.isTaskRegisteredAsync(TASK_NAME))) {
      // 15 minutes is the shortest interval the OS allows.
      await BackgroundTask.registerTaskAsync(TASK_NAME, { minimumInterval: 15 });
    }
    return true;
  } catch {
    return false;
  }
}
