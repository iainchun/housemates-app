import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { addDays, dueOn, formatClock, parseClock, parseDay, today, type Chore, type ClockTime, type Member } from './logic';

const PREF = 'housemates.reminders';          // "on" | "off"
const TIME = 'housemates.reminderTime';       // "HH:MM", phone's own time zone
const CHANNEL = 'chore-reminders';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export const remindersOn = () => {
  try { return localStorage.getItem(PREF) === 'on'; } catch { return false; }
};

export const reminderTime = (): ClockTime => {
  try { return parseClock(localStorage.getItem(TIME)); } catch { return parseClock(null); }
};
/** Saves the time. Call syncReminders afterwards to move what's already scheduled. */
export const setReminderTime = (t: ClockTime) => {
  try { localStorage.setItem(TIME, formatClock(t)); } catch {}
};

// One at a time: overlapping syncs would schedule the same reminder twice.
let queue: Promise<void> = Promise.resolve();
const enqueue = (job: () => Promise<void>) => {
  const next = queue.then(job);
  queue = next.catch(() => {});
  return next;
};

/** Ask for permission and turn reminders on. Returns whether they're on. */
export async function enableReminders(): Promise<boolean> {
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Chore reminders',
        // eslint-disable-next-line import/namespace -- re-exported enum the lint resolver misses
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    } catch (e) {
      // Always fails in Expo Go for SDK 58 (github.com/expo/expo/issues/53907).
      // Reminders still arrive, on a general channel.
      console.warn('Could not create the reminder channel', e);
    }
  }
  const res = await Notifications.requestPermissionsAsync();
  const granted = res.granted;
  try { localStorage.setItem(PREF, granted ? 'on' : 'off'); } catch {}
  return granted;
}

export async function disableReminders() {
  try { localStorage.setItem(PREF, 'off'); } catch {}
  await clearReminders();
}

/** Cancels what's scheduled but keeps the on/off choice (used when you leave a house). */
export const clearReminders = () => enqueue(() => Notifications.cancelAllScheduledNotificationsAsync());

/** Schedules one notification, at the chosen time, for each of the next 7 days that has chores for me. */
export const syncReminders = (me: string, chores: Chore[], members: Member[], done: Set<string>) =>
  enqueue(() => schedule(me, chores, members, done));

async function schedule(me: string, chores: Chore[], members: Member[], done: Set<string>) {
  if (!remindersOn()) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  const now = Date.now();
  const { hour, minute } = reminderTime();
  for (let i = 0; i < 7; i++) {
    const date = addDays(today(), i);
    const mine = dueOn(date, chores, members, done).filter((d) => d.who === me && !d.done);
    if (!mine.length) continue;
    const at = parseDay(date);
    at.setHours(hour, minute, 0, 0);
    if (at.getTime() <= now) continue;
    const names = mine.map((d) => d.chore.name);
    await Notifications.scheduleNotificationAsync({
      content: {
        title: mine.length === 1 ? 'One chore today' : `${mine.length} chores today`,
        body: names.join(', '),
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}
