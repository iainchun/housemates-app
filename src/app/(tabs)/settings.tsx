import { useState } from 'react';
import { Alert, Linking, Platform, ScrollView, Share, Switch, Text, useColorScheme, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useHousehold } from '@/lib/household';
import { currencyInfo, DEFAULT_CURRENCY, sameName } from '@/lib/logic';
import { disableReminders, enableReminders, reminderTime, remindersOn, setReminderTime, syncReminders } from '@/lib/reminders';
import { CurrencyPicker } from '@/components/currency';
import { Button, Field, Hero, Row, Screen, Section, SmallButton, useTheme } from '@/components/ui';

const PRIVACY_URL = 'https://housemates-privacy.expo.app';

/** A name that saves when you finish typing, and goes back if it's empty or can't be saved. */
function NameField({ label, saved, maxLength, onSave }: { label: string; saved: string; maxLength: number; onSave: (name: string) => Promise<boolean> }) {
  const [text, setText] = useState(saved);
  // follow changes made on other phones
  const [seen, setSeen] = useState(saved);
  if (seen !== saved) {
    setSeen(saved);
    setText(saved);
  }

  const save = async () => {
    const name = text.trim();
    if (!name || name === saved || !(await onSave(name))) setText(saved);
  };

  return <Field label={label} value={text} onChangeText={setText} maxLength={maxLength} onEndEditing={save} returnKeyType="done" />;
}

/** iPhones show the time as a button that opens a picker; Android opens its own dialog. */
function TimePicker({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const t = useTheme();
  const scheme = useColorScheme();
  if (Platform.OS === 'android') {
    const label = value.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return <SmallButton label={label} accessibilityLabel={`Reminder time, ${label}`}
      onPress={() => DateTimePickerAndroid.open({ mode: 'time', value, onValueChange: (_, d) => onChange(d) })} />;
  }
  return <DateTimePicker mode="time" display="compact" value={value} accentColor={t.acc} themeVariant={scheme === 'dark' ? 'dark' : 'light'}
    accessibilityLabel="Reminder time" onValueChange={(_, d) => onChange(d)} />;
}

export default function Settings() {
  const h = useHousehold();
  const t = useTheme();
  const [reminders, setReminders] = useState(remindersOn());
  const [remindAt, setRemindAt] = useState(() => {
    const { hour, minute } = reminderTime();
    const d = new Date();
    d.setHours(hour, minute, 0, 0);
    return d;
  });
  const myName = h.members.find((m) => m.id === h.me)?.name ?? '';

  const code = h.household?.inviteCode ?? '';
  const invite = () => Share.share({ message: `Join our house "${h.household?.name}" on Housemates with code ${code}` });

  const renameMe = async (name: string) => {
    if (h.members.some((m) => m.id !== h.me && sameName(m.name, name))) {
      Alert.alert('That name is taken', `Someone in your house is already called ${name}. Try adding a last initial.`);
      return false;
    }
    return h.renameMe(name);
  };

  const currency = h.household?.currency ?? DEFAULT_CURRENCY;
  const changeCurrency = (next: string) => {
    if (!h.buys.length && !h.payments.length) return void h.setCurrency(next);
    const plain = (c: string) => `${currencyInfo(c).whole ? '1,000' : '10.00'} ${c}`;   // the same saved amount in each
    Alert.alert(`Change to ${currencyInfo(next).name}?`,
      `This changes it for everyone in the house. Amounts you’ve already added aren’t converted: ${plain(currency)} becomes ${plain(next)}.`, [
        { text: 'Cancel', style: 'cancel' }, { text: 'Change', onPress: () => h.setCurrency(next) }]);
  };

  const toggleReminders = async (v: boolean) => {
    if (v) {
      const ok = await enableReminders();
      setReminders(ok);
      if (!ok) Alert.alert('Notifications are off', 'Turn on notifications for Housemates in your phone’s Settings.');
      else if (h.me) syncReminders(h.me, h.chores, h.housemates, h.done);
    } else {
      await disableReminders();
      setReminders(false);
    }
  };

  const changeTime = (d: Date) => {
    setRemindAt(d);
    setReminderTime({ hour: d.getHours(), minute: d.getMinutes() });
    if (h.me) syncReminders(h.me, h.chores, h.housemates, h.done).catch(() => {});
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <Hero eyebrow={h.household?.name} title="Settings" />

        <Section title="Invite housemates">
          <View style={{ backgroundColor: t.card, borderRadius: 18, padding: 16, gap: 12 }}>
            <Text style={{ color: t.mut }}>They install Housemates, tap “Join a house” and enter:</Text>
            <Text selectable style={{ color: t.ink, fontSize: 36, fontWeight: '700', letterSpacing: 6 }}>{code}</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button label="Share" onPress={invite} style={{ flex: 1 }} />
              <Button label="Copy" kind="ghost" onPress={() => Clipboard.setStringAsync(code)} style={{ flex: 1 }} />
            </View>
          </View>
        </Section>

        <Section title="You">
          <NameField label="Your name" saved={myName} maxLength={24} onSave={renameMe} />
          <Row title="Chore reminder" sub="On days you have chores"
            right={<Switch value={reminders} onValueChange={toggleReminders} trackColor={{ true: t.acc }} thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined} accessibilityLabel="Chore reminder" />} last={!reminders} />
          {reminders ? <Row title="Remind me at" sub={Platform.OS === 'android' ? 'Only on this phone. Can arrive a little late.' : 'Only on this phone'} right={<TimePicker value={remindAt} onChange={changeTime} />} last /> : null}
        </Section>

        <Section title="House">
          <NameField label="House name" saved={h.household?.name ?? ''} maxLength={40} onSave={h.renameHousehold} />
          <CurrencyPicker value={currency} onChange={changeCurrency} />
        </Section>

        <Section title="Help">
          <Button label="Suggest something or report a bug" kind="ghost" onPress={() => router.push('/feedback')} />
          <Button label="Privacy policy" kind="ghost" style={{ marginTop: 10 }} onPress={() =>
            Linking.openURL(PRIVACY_URL).catch(() => Alert.alert('Couldn’t open the privacy policy', PRIVACY_URL))} />
        </Section>

        <Section title="Leaving">
          <Button label="Leave house and delete account" kind="danger" onPress={() =>
            Alert.alert('Leave and delete your account?', 'This can’t be undone. You’ll come off every chore. Your name stays in the house’s records so past shared buys and balances still add up. To come back, join with the invite code and pick your name.', [
              { text: 'Cancel', style: 'cancel' }, { text: 'Leave and delete', style: 'destructive', onPress: () => h.deleteAccount() }])} />
        </Section>
      </ScrollView>
    </Screen>
  );
}
