import { Alert, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useHousehold, useNames } from '@/lib/household';
import { balances, formatMoney, parseDay, settleUp, shares, today } from '@/lib/logic';
import { Avatar, Button, Empty, Hero, Row, Screen, Section, SmallButton, useTheme } from '@/components/ui';

const short = (d: string) => parseDay(d).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });

export default function Buys() {
  const h = useHousehold();
  const name = useNames();
  const t = useTheme();
  const idx = (id: string) => h.members.findIndex((m) => m.id === id);

  const net = balances(h.members, h.buys, h.payments);
  const mine = net[h.me ?? ''] ?? 0;
  const plan = settleUp(net);
  const shown = h.members.filter((m) => !m.left || net[m.id]);   // moved out: only while money is owed
  const max = Math.max(1, ...shown.map((m) => Math.abs(net[m.id] ?? 0)));
  const title = mine > 0 ? `You’re owed ${formatMoney(mine)}` : mine < 0 ? `You owe ${formatMoney(-mine)}` : 'You’re all square';

  const history = [
    ...h.buys.map((b) => ({ kind: 'buy' as const, date: b.date, b })),
    ...h.payments.map((p) => ({ kind: 'pay' as const, date: p.date, p })),
  ].sort((a, b) => b.date.localeCompare(a.date));

  const markPaid = (s: { from: string; to: string; amount: number }) =>
    Alert.alert('Mark as paid?', `${name(s.from)} paid ${name(s.to)} ${formatMoney(s.amount)}.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Mark paid', onPress: () => h.recordPayment({ ...s, date: today() }) },
    ]);

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <Hero eyebrow="Shared buys" title={title} sub={`${h.buys.length} shared buy${h.buys.length === 1 ? '' : 's'} so far`} />

        <Section><Button label="+ Add a shared buy" onPress={() => router.push('/buy')} /></Section>

        {plan.length ? (
          <Section title="Settle up">
            <View style={{ backgroundColor: t.card, borderRadius: 18, paddingHorizontal: 16 }}>
              {plan.map((s, i) => (
                <Row key={s.from + s.to} last={i === plan.length - 1}
                  left={<Avatar name={name(s.from)} index={idx(s.from)} />}
                  title={`${name(s.from)} → ${name(s.to)}`} sub={formatMoney(s.amount)}
                  right={<SmallButton label="Mark paid" onPress={() => markPaid(s)} />} />
              ))}
            </View>
          </Section>
        ) : null}

        <Section title="Balances">
          {shown.map((m, i) => {
            const v = net[m.id] ?? 0;
            return (
              <Row key={m.id} last={i === shown.length - 1}
                left={<Avatar name={m.name} index={idx(m.id)} />}
                title={m.left ? `${m.name} (moved out)` : m.name}
                sub={v > 0 ? 'is owed' : v < 0 ? 'owes' : 'all square'}
                right={
                  <View style={{ alignItems: 'flex-end', width: 110 }}>
                    <Text style={{ color: v > 0 ? t.good : v < 0 ? t.bad : t.ink, fontWeight: '700' }}>{formatMoney(Math.abs(v))}</Text>
                    <View style={{ height: 8, width: '100%', borderRadius: 4, backgroundColor: t.line, marginTop: 4, overflow: 'hidden' }}>
                      <View style={{ height: '100%', width: `${Math.round((Math.abs(v) / max) * 100)}%`, backgroundColor: v >= 0 ? t.good : t.bad, borderRadius: 4 }} />
                    </View>
                  </View>
                } />
            );
          })}
        </Section>

        <Section title="History">
          {history.length ? history.map((x, i) => {
            const last = i === history.length - 1;
            if (x.kind === 'pay') {
              const p = x.p;
              return <Row key={p.id} last={last} left={<Avatar name={name(p.from)} index={idx(p.from)} />}
                title={`${name(p.from)} paid ${name(p.to)}`} sub={`Settle-up · ${short(p.date)}`}
                right={<Text style={{ color: t.ink, fontWeight: '700' }}>{formatMoney(p.amount)}</Text>}
                onPress={() => Alert.alert('Delete this payment?', 'Balances go back to before it was recorded.', [
                  { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => h.deletePayment(p.id) }])} />;
            }
            const b = x.b;
            const my = shares(b)[h.me ?? ''];
            return <Row key={b.id} last={last} left={<Avatar name={name(b.paidBy)} index={idx(b.paidBy)} />}
              title={b.item} sub={`${name(b.paidBy)} paid · ${short(b.date)} · split ${b.split.length} ways`}
              right={<View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: t.ink, fontWeight: '700' }}>{formatMoney(b.amount)}</Text>
                <Text style={{ color: t.mut, fontSize: 13 }}>{my != null ? `yours ${formatMoney(my)}` : 'not in split'}</Text>
              </View>}
              onPress={() => Alert.alert(b.item, `${formatMoney(b.amount)} paid by ${name(b.paidBy)}\nSplit: ${b.split.map(name).join(', ')}`, [
                { text: 'Close', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => h.deleteBuy(b.id) }])} />;
          }) : <Empty>Nothing yet. When someone buys toilet paper, add it here.</Empty>}
        </Section>
      </ScrollView>
    </Screen>
  );
}
