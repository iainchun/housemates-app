// Pure household logic: chore rotation, due dates, splitting and settling up.
// No React or Supabase here, so it can be tested with plain Node.

export type Member = { id: string; name: string; userId: string | null; left?: boolean };   // left = moved out
export type Freq =
  | { type: 'daily' }
  | { type: 'weekly'; days: number[] }      // 0 = Sunday … 6 = Saturday
  | { type: 'interval'; every: number };    // every N days
export type Chore = {
  id: string;
  name: string;
  freq: Freq;
  mode: 'rotate' | 'fixed';
  people: string[];                         // member ids, in turn order
  start: string;                            // YYYY-MM-DD
};
export type Buy = { id: string; item: string; amount: number; paidBy: string; split: string[]; date: string };
export type Payment = { id: string; from: string; to: string; amount: number; date: string };
export type Due = { chore: Chore; who: string; date: string; done: boolean };

export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// ---------- dates (always local calendar days, never UTC) ----------
export const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseDay = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
};
export const today = () => ymd(new Date());
export const addDays = (s: string, n: number) => {
  const d = parseDay(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
};
export const daysBetween = (a: string, b: string) =>
  Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / 864e5);

// ---------- chores ----------
/** Which occurrence of the chore falls on `date` (0, 1, 2 …), or -1 if it isn't due that day. */
export function occurrence(c: Chore, date: string): number {
  const d = daysBetween(c.start, date);
  if (d < 0) return -1;
  const f = c.freq;
  if (f.type === 'daily') return d;
  if (f.type === 'interval') return d % f.every === 0 ? d / f.every : -1;
  if (!f.days.includes(parseDay(date).getDay())) return -1;
  // count matching weekdays in [start, date)
  const startDow = parseDay(c.start).getDay();
  let k = Math.floor(d / 7) * f.days.length;
  for (let i = 0; i < d % 7; i++) if (f.days.includes((startDow + i) % 7)) k++;
  return k;
}

/** Who does occurrence k. People who have been removed from the house are skipped. */
export function assignee(c: Chore, k: number, members: Member[]): string | null {
  const people = c.people.filter((id) => members.some((m) => m.id === id));
  if (!people.length) return null;
  return c.mode === 'rotate' ? people[k % people.length] : people[0];
}

export const doneKey = (choreId: string, date: string) => `${choreId}|${date}`;

export function dueOn(date: string, chores: Chore[], members: Member[], done: Set<string>): Due[] {
  const out: Due[] = [];
  for (const chore of chores) {
    const k = occurrence(chore, date);
    if (k < 0) continue;
    const who = assignee(chore, k, members);
    if (!who) continue;
    out.push({ chore, who, date, done: done.has(doneKey(chore.id, date)) });
  }
  return out;
}

export function freqText(c: Chore, members: Member[]): string {
  const f = c.freq;
  let t = 'Every day';
  if (f.type === 'weekly') {
    const d = [...f.days].sort((a, b) => a - b).map((x) => DAY_NAMES[x]);
    t = d.length === 7 ? 'Every day' : d.length === 1 ? `Every ${d[0]}` : `${d.slice(0, -1).join(', ')} & ${d[d.length - 1]}`;
  }
  if (f.type === 'interval') t = `Every ${f.every} days`;
  const n = c.people.filter((id) => members.some((m) => m.id === id)).length;
  return c.mode === 'rotate' && n > 1 ? `${t} · rotates between ${n}` : t;
}

// ---------- money (all amounts in cents) ----------
/** Even split; leftover cents go to the first people in the list. */
export function shares(b: Pick<Buy, 'amount' | 'split'>): Record<string, number> {
  const n = b.split.length;
  const base = Math.floor(b.amount / n);
  let rest = b.amount - base * n;
  const out: Record<string, number> = {};
  for (const id of b.split) out[id] = base + (rest-- > 0 ? 1 : 0);
  return out;
}

/** Positive = the house owes them; negative = they owe. */
export function balances(members: Member[], buys: Buy[], payments: Payment[]): Record<string, number> {
  const net: Record<string, number> = {};
  for (const m of members) net[m.id] = 0;
  for (const b of buys) {
    net[b.paidBy] = (net[b.paidBy] ?? 0) + b.amount;
    const s = shares(b);
    for (const id in s) net[id] = (net[id] ?? 0) - s[id];
  }
  for (const p of payments) {
    net[p.from] = (net[p.from] ?? 0) + p.amount;
    net[p.to] = (net[p.to] ?? 0) - p.amount;
  }
  return net;
}

/** The fewest payments (greedy) that bring everyone back to zero. */
export function settleUp(net: Record<string, number>) {
  const creditors: [string, number][] = [];
  const debtors: [string, number][] = [];
  for (const id in net) {
    if (net[id] > 0) creditors.push([id, net[id]]);
    else if (net[id] < 0) debtors.push([id, -net[id]]);
  }
  creditors.sort((a, b) => b[1] - a[1]);
  debtors.sort((a, b) => b[1] - a[1]);
  const out: { from: string; to: string; amount: number }[] = [];
  let i = 0, j = 0;
  while (i < debtors.length && j < creditors.length) {
    const amt = Math.min(debtors[i][1], creditors[j][1]);
    if (amt > 0) out.push({ from: debtors[i][0], to: creditors[j][0], amount: amt });
    debtors[i][1] -= amt;
    creditors[j][1] -= amt;
    if (!debtors[i][1]) i++;
    if (!creditors[j][1]) j++;
  }
  return out;
}

export type Currency = { code: string; symbol: string; name: string; whole?: boolean };
// Amounts are saved in the smallest unit: cents, or whole won. `whole` marks currencies without cents.
// Ones with three decimal places (like Kuwaiti dinar) aren't supported.
export const CURRENCIES: Currency[] = [
  { code: 'CAD', symbol: '$', name: 'Canadian dollar' },
  { code: 'USD', symbol: '$', name: 'US dollar' },
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'GBP', symbol: '£', name: 'British pound' },
  { code: 'AUD', symbol: '$', name: 'Australian dollar' },
  { code: 'NZD', symbol: '$', name: 'New Zealand dollar' },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss franc' },
  { code: 'SEK', symbol: 'kr', name: 'Swedish krona' },
  { code: 'NOK', symbol: 'kr', name: 'Norwegian krone' },
  { code: 'DKK', symbol: 'kr', name: 'Danish krone' },
  { code: 'PLN', symbol: 'zł', name: 'Polish złoty' },
  { code: 'CZK', symbol: 'Kč', name: 'Czech koruna' },
  { code: 'RON', symbol: 'lei', name: 'Romanian leu' },
  { code: 'TRY', symbol: '₺', name: 'Turkish lira' },
  { code: 'ILS', symbol: '₪', name: 'Israeli shekel' },
  { code: 'AED', symbol: 'AED', name: 'UAE dirham' },
  { code: 'INR', symbol: '₹', name: 'Indian rupee' },
  { code: 'KRW', symbol: '₩', name: 'South Korean won', whole: true },
  { code: 'SGD', symbol: '$', name: 'Singapore dollar' },
  { code: 'HKD', symbol: '$', name: 'Hong Kong dollar' },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian ringgit' },
  { code: 'PHP', symbol: '₱', name: 'Philippine peso' },
  { code: 'THB', symbol: '฿', name: 'Thai baht' },
  { code: 'ZAR', symbol: 'R', name: 'South African rand' },
  { code: 'BRL', symbol: 'R$', name: 'Brazilian real' },
  { code: 'MXN', symbol: '$', name: 'Mexican peso' },
];
export const DEFAULT_CURRENCY = 'CAD';
/** A code this version of the app doesn't know is shown as the code itself. */
export const currencyInfo = (code: string): Currency => CURRENCIES.find((c) => c.code === code) ?? { code, symbol: code, name: code };
/** 123450 → "$1,234.50", "₩123,450", or "kr 1,234.50" when the symbol ends in a letter. */
export const formatMoney = (amount: number, currency: string) => {
  const { symbol, whole: noCents } = currencyInfo(currency);
  const [whole, part] = noCents ? [String(Math.abs(amount))] : (Math.abs(amount) / 100).toFixed(2).split('.');
  const last = symbol.slice(-1);
  const gap = last.toLowerCase() !== last.toUpperCase() ? '\u00a0' : '';   // is it a letter?
  return `${amount < 0 ? '-' : ''}${symbol}${gap}${whole.replace(/\B(?=(\d{3})+$)/g, ',')}${part ? `.${part}` : ''}`;
};
/** "12.5", "$12.50", "12,50" or "1,234.50" → cents (or whole won); NaN if it isn't an amount in that currency. */
export const parseMoney = (s: string, currency: string = DEFAULT_CURRENCY) => {
  let t = s.replace(/[^0-9.,]/g, '');
  // Some phone keypads type a comma as the decimal point.
  if (/,\d{0,2}$/.test(t)) t = t.replace(/\./g, '').replace(/,(?=\d{0,2}$)/, '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');   // "1.234" is how much of Europe writes 1,234
  t = t.replace(/,/g, '');
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return NaN;
  if (currencyInfo(currency).whole) return Number.isInteger(Number(t)) ? Number(t) : NaN;
  return Math.round(Number(t) * 100);
};

/** Names that would look the same to a housemate. The database has the same rule. */
export const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Time of day, on the phone's own clock. Saved as "HH:MM". */
export type ClockTime = { hour: number; minute: number };
export const DEFAULT_REMINDER: ClockTime = { hour: 8, minute: 0 };
export const formatClock = (t: ClockTime) => `${String(t.hour).padStart(2, '0')}:${String(t.minute).padStart(2, '0')}`;
/** Falls back to 8:00 if nothing sensible was saved. */
export function parseClock(s: string | null): ClockTime {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(s ?? '');
  return m ? { hour: Number(m[1]), minute: Number(m[2]) } : DEFAULT_REMINDER;
}
