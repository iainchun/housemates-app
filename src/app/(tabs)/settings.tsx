import { useState } from 'react';
import { Alert, ScrollView, Share, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useHousehold } from '@/lib/household';
import { sameName } from '@/lib/logic';
import { disableReminders, enableReminders, remindersOn, syncReminders } from '@/lib/reminders';
import { Button, Field, Hero, Row, Screen, Section, useTheme } from '@/components/ui';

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

export default function Settings() {
  const h = useHousehold();
  const t = useTheme();
  const [reminders, setReminders] = useState(remindersOn());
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
          <Row title="Morning reminder" sub="8 a.m. on days you have chores"
            right={<Switch value={reminders} onValueChange={toggleReminders} trackColor={{ true: t.acc }} accessibilityLabel="Morning reminder" />} last />
        </Section>

        <Section title="House">
          <NameField label="House name" saved={h.household?.name ?? ''} maxLength={40} onSave={h.renameHousehold} />
        </Section>

        <Section title="Help">
          <Button label="Suggest something or report a bug" kind="ghost" onPress={() => router.push('/feedback')} />
        </Section>

        <Section title="Leaving">
          <Button label="Leave this house" kind="danger" onPress={() =>
            Alert.alert('Leave this house?', 'You’ll come off every chore. Your name stays on past shared buys so balances still add up. You can rejoin with the invite code.', [
              { text: 'Cancel', style: 'cancel' }, { text: 'Leave', style: 'destructive', onPress: () => h.leaveHousehold() }])} />
          <Button label="Delete my account" kind="danger" style={{ marginTop: 10 }} onPress={() =>
            Alert.alert('Delete your account?', 'This can’t be undone. You’ll leave the house; your name stays on past shared buys so everyone’s balances still add up.', [
              { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => h.deleteAccount() }])} />
        </Section>
      </ScrollView>
    </Screen>
  );
}
