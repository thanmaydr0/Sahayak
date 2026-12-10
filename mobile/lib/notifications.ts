import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { supabase } from '@/lib/supabase';

export type NotificationPrefs = {
  digest_enabled: boolean;
  digest_hour_local: number;
  deadline_alerts_enabled: boolean;
  breaking_domain_alerts: boolean;
  expo_push_token: string | null;
  timezone: string;
};

const LOCAL_PREFS_KEY = 'sahayak:notification-prefs:v1';
const DAILY_LOCAL_ID_KEY = 'sahayak:daily-local-notification-id';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldPlaySound: true,
    shouldSetBadge: false,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export function defaultNotificationPrefs(): NotificationPrefs {
  let tz = 'Asia/Kolkata';
  try {
    tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    tz = 'Asia/Kolkata';
  }
  return {
    digest_enabled: true,
    digest_hour_local: 8,
    deadline_alerts_enabled: true,
    breaking_domain_alerts: false,
    expo_push_token: null,
    timezone: tz,
  };
}

export async function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync('daily-digest', {
    name: 'Daily Digest & Deadlines',
    importance: Notifications.AndroidImportance.HIGH,
    vibrationPattern: [0, 200, 120, 200],
    lightColor: '#0F6D5E',
  });
}

export async function getNotificationPrefs(userId: string): Promise<NotificationPrefs> {
  const defaults = defaultNotificationPrefs();
  try {
    const { data, error } = await supabase
      .from('user_notification_prefs')
      .select('digest_enabled,digest_hour_local,deadline_alerts_enabled,breaking_domain_alerts,expo_push_token,timezone')
      .eq('user_id', userId)
      .maybeSingle();
    if (!error && data) {
      const merged = { ...defaults, ...data } as NotificationPrefs;
      await AsyncStorage.setItem(`${LOCAL_PREFS_KEY}:${userId}`, JSON.stringify(merged));
      return merged;
    }
  } catch {
    // Fall back to local stored preferences.
  }

  const cached = await AsyncStorage.getItem(`${LOCAL_PREFS_KEY}:${userId}`);
  if (cached) {
    try {
      return { ...defaults, ...(JSON.parse(cached) as Partial<NotificationPrefs>) };
    } catch {
      // Ignore malformed cache.
    }
  }
  return defaults;
}

export async function requestAndRegisterNotifications(
  userId: string,
  prefs: NotificationPrefs,
): Promise<{ prefs: NotificationPrefs; permissionGranted: boolean; statusMessage: string }> {
  if (Platform.OS === 'web') {
    return {
      prefs,
      permissionGranted: false,
      statusMessage: 'Push alerts are supported in the Android & iOS mobile app.',
    };
  }

  await ensureAndroidChannels();

  const existing = await Notifications.getPermissionsAsync();
  let finalStatus = existing.status;
  if (finalStatus !== 'granted') {
    const requested = await Notifications.requestPermissionsAsync();
    finalStatus = requested.status;
  }

  if (finalStatus !== 'granted') {
    const updated = { ...prefs, digest_enabled: false };
    await saveNotificationPrefs(userId, updated);
    return {
      prefs: updated,
      permissionGranted: false,
      statusMessage: 'Notification permission denied. Enable notifications in Android Settings anytime.',
    };
  }

  let expoPushToken: string | null = prefs.expo_push_token;
  if (Device.isDevice) {
    try {
      const projectId = Constants.expoConfig?.extra?.eas?.projectId
        || Constants.easConfig?.projectId;
      if (projectId) {
        const tokenRes = await Notifications.getExpoPushTokenAsync({ projectId });
        expoPushToken = tokenRes.data;
      }
    } catch {
      // Emulator / local dev without Firebase credentials still gets local daily schedule cleanly.
    }
  }

  const nextPrefs: NotificationPrefs = {
    ...prefs,
    expo_push_token: expoPushToken,
  };
  await saveNotificationPrefs(userId, nextPrefs);
  await syncLocalDailySchedule(nextPrefs);

  return {
    prefs: nextPrefs,
    permissionGranted: true,
    statusMessage: expoPushToken
      ? `Daily push & local digest active for ${formatHourLabel(nextPrefs.digest_hour_local)}.`
      : `Daily on-device digest scheduled for ${formatHourLabel(nextPrefs.digest_hour_local)}.`,
  };
}

export async function saveNotificationPrefs(userId: string, prefs: NotificationPrefs): Promise<void> {
  await AsyncStorage.setItem(`${LOCAL_PREFS_KEY}:${userId}`, JSON.stringify(prefs));
  const nowIso = new Date().toISOString();
  try {
    await supabase.from('user_notification_prefs').upsert({
      user_id: userId,
      expo_push_token: prefs.expo_push_token,
      platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web',
      timezone: prefs.timezone,
      digest_enabled: prefs.digest_enabled,
      digest_hour_local: prefs.digest_hour_local,
      deadline_alerts_enabled: prefs.deadline_alerts_enabled,
      breaking_domain_alerts: prefs.breaking_domain_alerts,
      updated_at: nowIso,
    }, { onConflict: 'user_id' });
  } catch {
    // Offline fallback already persisted locally.
  }
  await syncLocalDailySchedule(prefs);
}

export async function syncLocalDailySchedule(prefs: NotificationPrefs): Promise<void> {
  if (Platform.OS === 'web') return;
  try {
    const existingId = await AsyncStorage.getItem(DAILY_LOCAL_ID_KEY);
    if (existingId) {
      await Notifications.cancelScheduledNotificationAsync(existingId).catch(() => null);
      await AsyncStorage.removeItem(DAILY_LOCAL_ID_KEY);
    }

    if (!prefs.digest_enabled) return;
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status !== 'granted') return;

    await ensureAndroidChannels();
    const id = await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Sahayak Daily Brief Ready',
        body: 'Tap to see fresh domain news, scholarships & closing deadlines for your profile.',
        sound: true,
        data: { route: '/news' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: prefs.digest_hour_local,
        minute: 0,
        ...(Platform.OS === 'android' ? { channelId: 'daily-digest' } : {}),
      },
    });
    await AsyncStorage.setItem(DAILY_LOCAL_ID_KEY, id);
  } catch {
    // Ignore scheduling errors on unsupported runtimes.
  }
}

export async function sendTestDigestNow(): Promise<string> {
  if (Platform.OS !== 'web') {
    await ensureAndroidChannels();
    const perm = await Notifications.getPermissionsAsync();
    if (perm.status === 'granted') {
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Sahayak Daily Brief (Preview)',
          body: 'Fresh domain updates, scholarship matches & deadlines tailored to your branch.',
          sound: true,
          data: { route: '/news' },
        },
        trigger: null,
      });
    }
  }

  try {
    const { data, error } = await supabase.functions.invoke<{ sent?: number; status?: string }>('daily-digest-dispatch', {
      body: { mode: 'test_self' },
    });
    if (!error && (data?.sent ?? 0) > 0) {
      return 'Sent both remote Expo push & local digest preview!';
    }
  } catch {
    // Local preview still ran if device granted permission.
  }
  return 'Local digest preview triggered cleanly.';
}

export function formatHourLabel(hour24: number): string {
  const normalized = ((hour24 % 24) + 24) % 24;
  if (normalized === 0) return '12:00 AM';
  if (normalized < 12) return `${normalized}:00 AM`;
  if (normalized === 12) return '12:00 PM';
  return `${normalized - 12}:00 PM`;
}
