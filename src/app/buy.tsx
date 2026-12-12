import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useHousehold } from '@/lib/household';
import { addDays, currencyInfo, DEFAULT_CURRENCY, parseMoney, today } from '@/lib/logic';
import { Button, Choices, Field, ModalStatusBar, Screen, useBottomSpace, useModalTop, useTheme } from '@/components/ui';

export default function BuyForm() {
  const h = useHousehold();
  const t = useTheme();
  const top = useModalTop();
  const bottom = useBottomSpace();
  const [item, setItem] = useState('');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState(h.me ?? h.housemates[0]?.id ?? '');
  const [split, setSplit] = useState(h.housemates.map((m) => m.id));
  const [date, setDate] = useState(today());
  const [saving, setSaving] = useState(false);

  const currency = currencyInfo(h.household?.currency ?? DEFAULT_CURRENCY);
  const cents = parseMoney(amount, currency.code);
  const n = split.length;
  const preview = !(cents > 0) ? 'Enter the total to see each share'
    : !n ? 'Pick at least one person'
    : `${h.money(Math.floor(cents / n))}${cents % n ? `–${h.money(Math.floor(cents / n) + 1)}` : ''} each · ${n} ${n === 1 ? 'person' : 'people'}`;

  const save = async () => {
    if (!item.trim()) return Alert.alert('What was bought?');
    if (!(cents > 0)) return Alert.alert('Enter the total that was paid');
    if (!n) return Alert.alert('Pick who it’s split between');
    setSaving(true);
    const ok = await h.addBuy({ item, amount: cents, paidBy, split: h.housemates.map((m) => m.id).filter((id) => split.includes(id)), date });
    setSaving(false);
    if (ok) router.back();
  };

  return (
    <Screen>
      <ModalStatusBar />
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingTop: top, paddingBottom: bottom }} keyboardShouldPersistTaps="handled">
          <Text style={{ color: t.ink, fontSize: 28, fontWeight: '700', marginBottom: 18 }} accessibilityRole="header">Add a shared buy</Text>
          <Field label="What was it?" value={item} onChangeText={setItem} placeholder="e.g. Toilet paper, 30 rolls" maxLength={60} autoFocus />
          <Field label={`Total paid (${currency.symbol})`} value={amount} onChangeText={setAmount} placeholder={currency.whole ? '0' : '0.00'} keyboardType={currency.whole ? 'number-pad' : 'decimal-pad'} />
          <Choices label="Paid by" value={[paidBy]} onChange={(v) => setPaidBy(v[0])} options={h.housemates.map((m) => ({ value: m.id, label: m.name }))} />
          <Choices label="Split between" multi value={split} onChange={setSplit} options={h.housemates.map((m) => ({ value: m.id, label: m.name }))} />
          <Choices label="When" value={[date]} onChange={(v) => setDate(v[0])}
            options={[{ value: today(), label: 'Today' }, { value: addDays(today(), -1), label: 'Yesterday' }, { value: addDays(today(), -2), label: '2 days ago' }]} />
          <Text style={{ color: t.ink, backgroundColor: t.card, borderRadius: 12, padding: 14, fontWeight: '700', marginBottom: 16, overflow: 'hidden' }}>{preview}</Text>
          <View style={{ gap: 10 }}>
            <Button label={saving ? 'Adding…' : 'Add'} onPress={save} disabled={saving} />
            <Button label="Cancel" kind="ghost" onPress={() => router.back()} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
