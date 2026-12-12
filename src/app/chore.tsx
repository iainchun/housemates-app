import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useHousehold } from '@/lib/household';
import { addDays, DAY_NAMES, parseDay, today, type Freq } from '@/lib/logic';
import { Button, Choices, Field, ModalStatusBar, Screen, useBottomSpace, useModalTop, useTheme } from '@/components/ui';

type FreqType = Freq['type'];

export default function ChoreForm() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const h = useHousehold();
  const t = useTheme();
  const top = useModalTop();
  const bottom = useBottomSpace();
  const existing = h.chores.find((c) => c.id === id);

  const [name, setName] = useState(existing?.name ?? '');
  const [type, setType] = useState<FreqType>(existing?.freq.type ?? 'daily');
  const [days, setDays] = useState<number[]>(existing?.freq.type === 'weekly' ? existing.freq.days : [parseDay(today()).getDay()]);
  const [every, setEvery] = useState(String(existing?.freq.type === 'interval' ? existing.freq.every : 3));
  const [mode, setMode] = useState<'rotate' | 'fixed'>(existing?.mode ?? 'rotate');
  const [people, setPeople] = useState<string[]>(existing?.people.filter((p) => h.housemates.some((m) => m.id === p)) ?? h.housemates.map((m) => m.id));
  const [start, setStart] = useState(existing?.start ?? today());
  const [saving, setSaving] = useState(false);

  const startOptions = [...new Set([start, today(), addDays(today(), 1)])].map((d) => ({
    value: d,
    label: d === today() ? 'Today' : d === addDays(today(), 1) ? 'Tomorrow' : parseDay(d).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }),
  }));

  const save = async () => {
    if (!name.trim()) return Alert.alert('Give the chore a name');
    if (!people.length) return Alert.alert('Pick at least one person');
    if (type === 'weekly' && !days.length) return Alert.alert('Pick at least one day');
    const n = Math.max(2, Math.min(90, parseInt(every, 10) || 3));
    const freq: Freq = type === 'weekly' ? { type, days } : type === 'interval' ? { type, every: n } : { type: 'daily' };
    // keep turn order the same as the housemates list
    const ordered = h.housemates.map((m) => m.id).filter((m) => people.includes(m));
    setSaving(true);
    const ok = await h.saveChore({ id: existing?.id, name, freq, mode, people: ordered, start });
    setSaving(false);
    if (ok) router.back();
  };

  const remove = () => Alert.alert('Delete chore?', `“${existing?.name}” will disappear from everyone’s list.`, [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Delete', style: 'destructive', onPress: async () => { if (await h.deleteChore(existing!.id)) router.back(); } },
  ]);

  return (
    <Screen>
      <ModalStatusBar />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: top, paddingBottom: bottom }} keyboardShouldPersistTaps="handled">
          <Text style={{ color: t.ink, fontSize: 28, fontWeight: '700', marginBottom: 18 }} accessibilityRole="header">{existing ? 'Edit chore' : 'New chore'}</Text>
          <Field label="Chore" value={name} onChangeText={setName} placeholder="e.g. Clean the fridge" maxLength={60} autoFocus={!existing} />
          <Choices label="How often" value={[type]} onChange={(v) => setType(v[0])}
            options={[{ value: 'daily', label: 'Every day' }, { value: 'weekly', label: 'Certain days' }, { value: 'interval', label: 'Every few days' }]} />
          {type === 'weekly' ? <Choices label="Which days" multi value={days} onChange={setDays} options={DAY_NAMES.map((d, i) => ({ value: i, label: d }))} /> : null}
          {type === 'interval' ? <Field label="Every how many days" value={every} onChangeText={setEvery} keyboardType="number-pad" maxLength={2} /> : null}
          <Choices label="Who does it" value={[mode]} onChange={(v) => { setMode(v[0]); if (v[0] === 'fixed') setPeople((p) => p.slice(0, 1)); }}
            options={[{ value: 'rotate', label: 'Take turns' }, { value: 'fixed', label: 'Always the same person' }]} />
          <Choices multi={mode === 'rotate'} value={people} onChange={setPeople} options={h.housemates.map((m) => ({ value: m.id, label: m.name }))} />
          <Choices label="Starting" value={[start]} onChange={(v) => setStart(v[0])} options={startOptions} />
          <View style={{ gap: 10, marginTop: 8 }}>
            <Button label={saving ? 'Saving…' : 'Save'} onPress={save} disabled={saving} />
            <Button label="Cancel" kind="ghost" onPress={() => router.back()} />
            {existing ? <Button label="Delete chore" kind="danger" onPress={remove} /> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
