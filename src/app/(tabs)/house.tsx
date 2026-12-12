import { useState } from 'react';
import { Alert, ScrollView, Share, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import * as Clipboard from 'expo-clipboard';
import { useHousehold } from '@/lib/household';
import { freqText } from '@/lib/logic';
import { disableReminders, enableReminders, remindersOn, syncReminders } from '@/lib/reminders';
import { Avatar, Button, Empty, Field, Hero, Row, Screen, Section, SmallButton, useTheme } from '@/components/ui';

export default function House() {
  const h = useHousehold();
  const t = useTheme();
  const [houseName, setHouseName] = useState(h.household?.name ?? '');
  const [newMember, setNewMember] = useState('');
  const [reminders, setReminders] = useState(remindersOn());
  // follow renames made by housemates
  const [seenName, setSeenName] = useState(h.household?.name);
  if (seenName !== h.household?.name) {
    setSeenName(h.household?.name);
    setHouseName(h.household?.name ?? '');
  }

  const code = h.household?.inviteCode ?? '';
  const invite = () => Share.share({ message: `Join our house "${h.household?.name}" on Housemates with code ${code}` });

  const addMember = async () => {
    const n = newMember.trim();
    if (!n) return;
    const same = h.members.find((m) => m.name.toLowerCase() === n.toLowerCase());
    if (same?.left) return Alert.alert(`${same.name} used to live here`, 'They can come back by joining with the invite code and picking their name.');
    if (same) return Alert.alert('That name is already in the house');
    if (await h.addMember(n)) setNewMember('');
  };

  const memberMenu = (id: string) => {
    const m = h.members.find((x) => x.id === id)!;
    if (id === h.me) return;
    const inMoney = h.buys.some((b) => b.paidBy === id || b.split.includes(id)) || h.payments.some((p) => p.from === id || p.to === id);
    const options: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [{ text: 'Cancel', style: 'cancel' }];
    if (m.userId) options.push({ text: 'Free up name (they reinstalled)', onPress: () => h.releaseMember(id) });
    options.push({ text: `Remove ${m.name}`, style: 'destructive', onPress: () => h.removeMember(id) });
    Alert.alert(m.name, inMoney ? `If you remove them, they come off every chore. Their name stays on past shared buys so balances still add up.` : m.userId ? 'Has joined on their phone.' : 'Hasn’t joined yet. Send them the invite code.', options);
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
        <Hero eyebrow="Your house" title={h.household?.name ?? ''} sub={`${h.housemates.length} housemate${h.housemates.length === 1 ? '' : 's'} · ${h.chores.length} chore${h.chores.length === 1 ? '' : 's'}`} />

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

        <Section title="Housemates">
          {h.housemates.map((m, i) => (
            <Row key={m.id} last={i === h.housemates.length - 1} left={<Avatar name={m.name} index={h.members.indexOf(m)} />}
              title={m.id === h.me ? `${m.name} (you)` : m.name}
              sub={m.userId ? 'Joined' : 'Not joined yet'}
              onPress={m.id === h.me ? undefined : () => memberMenu(m.id)} />
          ))}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <TextInput value={newMember} onChangeText={setNewMember} placeholder="Add a housemate by name" placeholderTextColor={t.mut}
              maxLength={24} onSubmitEditing={addMember} returnKeyType="done" accessibilityLabel="New housemate name"
              style={{ flex: 1, minHeight: 48, borderWidth: 1.5, borderColor: t.line, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: t.ink }} />
            <SmallButton label="Add" onPress={addMember} />
          </View>
        </Section>

        <Section title="Chores" right={<SmallButton label="+ Add" onPress={() => router.push('/chore')} />}>
          {h.chores.length ? h.chores.map((c, i) => (
            <Row key={c.id} last={i === h.chores.length - 1} title={c.name}
              sub={`${freqText(c, h.housemates)} · ${c.people.map((id) => h.housemates.find((m) => m.id === id)?.name).filter(Boolean).join(', ') || 'nobody yet'}`}
              onPress={() => router.push({ pathname: '/chore', params: { id: c.id } })} />
          )) : <Empty>No chores yet. Tap “+ Add” to make the first one.</Empty>}
        </Section>

        <Section title="Settings">
          <Row title="Morning reminder" sub="8 a.m. on days you have chores"
            right={<Switch value={reminders} onValueChange={toggleReminders} trackColor={{ true: t.acc }} accessibilityLabel="Morning reminder" />} last />
          <Field label="House name" value={houseName} onChangeText={setHouseName} maxLength={40}
            onEndEditing={() => { if (houseName.trim() && houseName.trim() !== h.household?.name) h.renameHousehold(houseName); }} />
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
