import * as Notifications from 'expo-notifications';
import { Platform as RNPlatform } from 'react-native';
import { ReminderFrequency, SavedItem } from '../types';
import { formatRelativeTime } from '../utils/url';
import { getAllItems } from './db';

const CHANNEL_ID = 'keepvault-digest';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

function frequencyToSeconds(freq: ReminderFrequency): number {
  switch (freq) {
    case 'daily':
      return 60 * 60 * 24;
    case 'every3days':
      return 60 * 60 * 24 * 3;
    case 'weekly':
    default:
      return 60 * 60 * 24 * 7;
  }
}

export async function ensureNotificationPermissions(): Promise<boolean> {
  if (RNPlatform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: 'KeepVault Digest',
      importance: Notifications.AndroidImportance.DEFAULT,
      vibrationPattern: [0, 200, 120, 200],
      lightColor: '#7390FF',
    });
  }
  const existing = await Notifications.getPermissionsAsync();
  if (existing.granted) return true;
  const requested = await Notifications.requestPermissionsAsync();
  return requested.granted;
}

function pickForgottenSave(items: SavedItem[]): SavedItem | null {
  if (items.length === 0) return null;
  // Prefer older saved items so the user actually rediscovers gems they forgot
  const sorted = [...items].sort((a, b) => a.createdAt - b.createdAt);
  const olderHalf = sorted.slice(0, Math.max(1, Math.ceil(sorted.length * 0.6)));
  return olderHalf[Math.floor(Math.random() * olderHalf.length)];
}

export async function syncDigestReminder(
  enabled: boolean,
  frequency: ReminderFrequency
): Promise<{ granted: boolean; scheduled: boolean }> {
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!enabled) return { granted: true, scheduled: false };

  const granted = await ensureNotificationPermissions();
  if (!granted) return { granted: false, scheduled: false };

  const items = await getAllItems();
  const pick = pickForgottenSave(items);
  const title = pick
    ? `Rediscover: ${pick.title.slice(0, 48)}`
    : 'KeepVault Weekly Digest';
  const body = pick
    ? pick.summary
      ? `${pick.summary.slice(0, 110)} (saved ${formatRelativeTime(pick.createdAt)})`
      : `Saved ${formatRelativeTime(pick.createdAt)} in ${pick.category}. Tap to revisit!`
    : 'Open KeepVault to revisit your saved tools, tricks, and repos.';

  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      data: pick ? { itemId: pick.id } : {},
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: frequencyToSeconds(frequency),
      repeats: true,
      channelId: CHANNEL_ID,
    },
  });

  return { granted: true, scheduled: true };
}

export async function sendTestDigestNotification(): Promise<boolean> {
  const granted = await ensureNotificationPermissions();
  if (!granted) return false;
  const items = await getAllItems();
  const pick = pickForgottenSave(items);

  await Notifications.scheduleNotificationAsync({
    content: {
      title: pick ? `Rediscover: ${pick.title.slice(0, 48)}` : 'KeepVault Reminder Test',
      body: pick
        ? pick.summary
          ? pick.summary.slice(0, 115)
          : `Saved ${formatRelativeTime(pick.createdAt)} — tap to open!`
        : 'Digest notifications are working on your phone!',
      data: pick ? { itemId: pick.id } : {},
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: 2,
      channelId: CHANNEL_ID,
    },
  });
  return true;
}
