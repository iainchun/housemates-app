import { test } from 'node:test';
import assert from 'node:assert/strict';
import { occurrence, assignee, dueOn, shares, balances, settleUp, CURRENCIES, formatMoney, parseMoney, addDays, sameName, formatClock, parseClock, type Chore, type Member } from './logic.ts';

const members: Member[] = ['Maya', 'Jordan', 'Sam', 'Priya'].map((name, i) => ({ id: `m${i + 1}`, name, userId: null }));
const chore = (c: Partial<Chore>): Chore => ({ id: 'c', name: 'x', freq: { type: 'daily' }, mode: 'rotate', people: ['m1', 'm2', 'm3', 'm4'], start: '2026-12-01', ...c });

test('daily chores rotate one person per day', () => {
  const c = chore({});
  const who = ['2026-12-01', '2026-12-02', '2026-12-05'].map((d) => assignee(c, occurrence(c, d), members));
  assert.deepEqual(who, ['m1', 'm2', 'm1']);
});

test('nothing is due before the start date', () => {
  assert.equal(occurrence(chore({}), '2026-11-30'), -1);
});

test('weekly chores only fall on their days and rotate per occurrence', () => {
  // 2026-12-01 is a Tuesday. Mon & Thu: Thu 3rd, Mon 7th, Thu 10th, Mon 14th
  const c = chore({ freq: { type: 'weekly', days: [1, 4] }, people: ['m2', 'm3'] });
  assert.equal(occurrence(c, '2026-12-02'), -1);
  assert.deepEqual(['2026-12-03', '2026-12-07', '2026-12-10', '2026-12-14'].map((d) => occurrence(c, d)), [0, 1, 2, 3]);
  assert.equal(assignee(c, occurrence(c, '2026-12-14'), members), 'm3');
});

test('weekly count matches brute force over a year', () => {
  const c = chore({ freq: { type: 'weekly', days: [0, 3, 6] }, start: '2026-03-04' });
  let k = 0;
  for (let i = 0; i < 400; i++) {
    const d = addDays(c.start, i);
    const o = occurrence(c, d);
    if (o >= 0) { assert.equal(o, k); k++; }
  }
});

test('every-N-days chores', () => {
  const c = chore({ freq: { type: 'interval', every: 3 }, mode: 'fixed', people: ['m4'] });
  assert.equal(occurrence(c, '2026-12-04'), 1);
  assert.equal(occurrence(c, '2026-12-05'), -1);
  assert.equal(assignee(c, 7, members), 'm4');
});

test('removed housemates are skipped in the rotation', () => {
  const c = chore({ people: ['m1', 'gone', 'm2'] });
  assert.equal(assignee(c, 1, members), 'm2');
});

test('dueOn marks done chores', () => {
  const d = dueOn('2026-12-01', [chore({ id: 'a' })], members, new Set(['a|2026-12-01']));
  assert.equal(d.length, 1);
  assert.equal(d[0].done, true);
});

test('shares spread leftover cents and always add up', () => {
  const s = shares({ amount: 2899, split: ['m1', 'm2', 'm3', 'm4'] });
  assert.deepEqual(Object.values(s), [725, 725, 725, 724]);
  assert.equal(Object.values(s).reduce((a, b) => a + b), 2899);
});

test('balances and settle-up bring everyone to zero', () => {
  const buys = [
    { id: '1', item: 'TP', amount: 2899, paidBy: 'm2', split: ['m1', 'm2', 'm3', 'm4'], date: '2026-12-08' },
    { id: '2', item: 'Soap', amount: 1150, paidBy: 'm1', split: ['m1', 'm2', 'm3', 'm4'], date: '2026-12-09' },
    { id: '3', item: 'Towels', amount: 1399, paidBy: 'm3', split: ['m1', 'm2', 'm3'], date: '2026-12-10' },
  ];
  const net = balances(members, buys, []);
  assert.equal(Object.values(net).reduce((a, b) => a + b), 0);
  const plan = settleUp(net);
  const after = balances(members, buys, plan.map((p, i) => ({ id: `p${i}`, date: '', ...p })));
  assert.ok(Object.values(after).every((v) => v === 0));
  assert.ok(plan.length <= members.length - 1);
});

test('parseMoney', () => {
  assert.equal(parseMoney('$28.99'), 2899);
  assert.equal(parseMoney('12.5'), 1250);
  assert.equal(parseMoney('12,50'), 1250);
  assert.equal(parseMoney('1,234'), 123400);
  assert.equal(parseMoney('1,234.50'), 123450);
  assert.equal(parseMoney('1.234,50'), 123450);
  assert.equal(parseMoney('1.234'), 123400);
  assert.equal(parseMoney('kr 12,50'), 1250);
  for (const bad of ['abc', '', '.', '1.2.3']) assert.ok(Number.isNaN(parseMoney(bad)), bad);
});

test('names match whatever the capitals or spaces around them', () => {
  assert.ok(sameName('Alex', ' alex '));
  assert.ok(!sameName('Alex', 'Alex K'));
});

test('reminder times survive saving, and bad ones become 8:00', () => {
  for (const t of [{ hour: 0, minute: 0 }, { hour: 7, minute: 5 }, { hour: 23, minute: 59 }]) assert.deepEqual(parseClock(formatClock(t)), t);
  for (const bad of [null, '', '24:00', '7:5', '08:60', 'on']) assert.deepEqual(parseClock(bad), { hour: 8, minute: 0 });
});

test('formatMoney', () => {
  assert.equal(formatMoney(625, 'CAD'), '$6.25');
  assert.equal(formatMoney(0, 'EUR'), '€0.00');
  assert.equal(formatMoney(123456789, 'GBP'), '£1,234,567.89');
  assert.equal(formatMoney(123450, 'SEK'), 'kr\u00a01,234.50');
  assert.equal(formatMoney(100, 'BRL'), 'R$1.00');
  assert.equal(formatMoney(-5, 'USD'), '-$0.05');
  assert.equal(formatMoney(100, 'XYZ'), 'XYZ\u00a01.00');
  assert.equal(new Set(CURRENCIES.map((c) => c.code)).size, CURRENCIES.length);
  for (const c of CURRENCIES) assert.equal(new Intl.NumberFormat('en', { style: 'currency', currency: c.code }).resolvedOptions().maximumFractionDigits, c.whole ? 0 : 2, c.code);
});

test('won has no cents', () => {
  assert.equal(formatMoney(12000, 'KRW'), '₩12,000');
  assert.equal(formatMoney(0, 'KRW'), '₩0');
  for (const s of ['12000', '12,000', '12.000', '₩12,000']) assert.equal(parseMoney(s, 'KRW'), 12000, s);
  for (const bad of ['12.50', '12,5', 'abc', '']) assert.ok(Number.isNaN(parseMoney(bad, 'KRW')), bad);
});
