import { useMemo } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { Link } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useHousehold, useNames } from '@/lib/household';
import { addDays, balances, dueOn, formatMoney, freqText, parseDay, type Due } from '@/lib/logic';
import { Avatar, Empty, Hero, Row, Screen, Section, SmallButton, useTheme } from '@/components/ui';

const longDate = (d: string) => parseDay(d).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });

function ChoreCard({ d, onToggle, members }: { d: Due; onToggle: () => void; members: Parameters<typeof freqText>[1] }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onToggle}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: d.done }}
      accessibilityLabel={d.chore.name}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: t.card, borderRadius: 18, padding: 16, marginBottom: 10, opacity: pressed ? 0.85 : 1 })}
    >
      <View style={{ width: 30, height: 30, borderRadius: 10, borderWidth: 2.5, borderColor: d.done ? t.good : t.ink, backgroundColor: d.done ? t.good : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
        {d.done ? <Text style={{ color: '#fff', fontWeight: '900', fontSize: 16 }}>✓</Text> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ color: d.done ? t.mut : t.ink, fontSize: 18, fontWeight: '700', textDecorationLine: d.done ? 'line-through' : 'none' }}>{d.chore.name}</Text>
        <Text style={{ color: t.mut, fontSize: 14 }}>{d.done ? 'Done · tap to undo' : freqText(d.chore, members)}</Text>
      </View>
    </Pressable>
  );
}

export default function Today() {
  const h = useHousehold();
  const name = useNames();
  const t = useTheme();
  const day = h.day;
  const idx = (id: string) => h.members.findIndex((m) => m.id === id);

  const { mine, others, upcoming } = useMemo(() => {
    const list = dueOn(day, h.chores, h.housemates, h.done);
    const up: Due[] = [];
    for (let i = 1; i <= 6; i++) up.push(...dueOn(addDays(day, i), h.chores, h.housemates, h.done).filter((d) => d.who === h.me));
    return { mine: list.filter((d) => d.who === h.me), others: list.filter((d) => d.who !== h.me), upcoming: up };
  }, [day, h.chores, h.housemates, h.done, h.me]);

  const owe = -(balances(h.members, h.buys, h.payments)[h.me ?? ''] ?? 0);
  const left = mine.filter((d) => !d.done).length;
  const title = left ? `${left} chore${left > 1 ? 's' : ''} for you today` : mine.length ? 'All done for today' : 'Nothing on your list today';

  const toggle = (d: Due) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    h.toggleDone(d.chore.id, d.date);
  };

  return (
    <Screen>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <Hero eyebrow={longDate(day)} title={title} sub={`${name(h.me)} · ${h.household?.name ?? ''}`} />

        <Section title="Your list">
          {mine.length ? mine.map((d) => <ChoreCard key={d.chore.id} d={d} members={h.housemates} onToggle={() => toggle(d)} />)
            : <Empty>{h.chores.length ? 'You’re free today. Enjoy it.' : 'No chores yet. Add some in the House tab.'}</Empty>}
        </Section>

        {owe > 0 ? (
          <Section>
            <Link href="/buys" asChild>
              <Pressable style={{ flexDirection: 'row', justifyContent: 'space-between', backgroundColor: t.card, borderRadius: 16, padding: 16 }}>
                <Text style={{ color: t.ink, fontWeight: '700' }}>You owe {formatMoney(owe)} for shared buys</Text>
                <Text style={{ color: t.acc, fontWeight: '700' }}>Settle →</Text>
              </Pressable>
            </Link>
          </Section>
        ) : null}

        {others.length ? (
          <Section title="Everyone else today">
            {others.map((d, i) => (
              <Row
                key={d.chore.id}
                last={i === others.length - 1}
                left={<Avatar name={name(d.who)} index={idx(d.who)} />}
                title={d.chore.name}
                sub={name(d.who)}
                right={<SmallButton label={d.done ? 'Done' : 'Mark done'} on={d.done} onPress={() => toggle(d)} accessibilityLabel={`${d.done ? 'Mark not done' : 'Mark done'}: ${d.chore.name}`} />}
              />
            ))}
          </Section>
        ) : null}

        <Section title="Coming up for you">
          {upcoming.length ? upcoming.map((d, i) => (
            <Row key={d.chore.id + d.date} last={i === upcoming.length - 1} title={d.chore.name}
              sub={parseDay(d.date).toLocaleDateString('en-CA', { weekday: 'long', month: 'short', day: 'numeric' })} />
          )) : <Empty>Nothing in the next 6 days.</Empty>}
        </Section>
      </ScrollView>
    </Screen>
  );
}
