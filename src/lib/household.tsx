import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Platform } from 'react-native';
import Constants from 'expo-constants';
import { supabase, ensureSignedIn, isConfigured } from './supabase';
import { CaptchaError } from './captcha';
import { addDays, DEFAULT_CURRENCY, doneKey, formatMoney, parseDay, today, type Buy, type Chore, type Member, type Payment } from './logic';
import { clearReminders, syncReminders } from './reminders';

export type Household = { id: string; name: string; inviteCode: string; currency: string };
export type FeedbackKind = 'suggestion' | 'bug';
export type Preview = { householdId: string; householdName: string; members: { id: string; name: string; claimed: boolean }[] };

type State = {
  status: 'loading' | 'ready' | 'error' | 'unconfigured';
  error?: string;
  needsCheck?: boolean;            // the captcha was closed or didn't load
  userId: string | null;
  household: Household | null;
  me: string | null;               // my member id
  members: Member[];
  chores: Chore[];
  done: Set<string>;
  buys: Buy[];
  payments: Payment[];
};

const empty: State = { status: 'loading', userId: null, household: null, me: null, members: [], chores: [], done: new Set(), buys: [], payments: [] };

// ---------- row mapping ----------
const toChore = (r: any): Chore => ({
  id: r.id,
  name: r.name,
  freq: r.freq_type === 'weekly' ? { type: 'weekly', days: r.days ?? [] } : r.freq_type === 'interval' ? { type: 'interval', every: r.every } : { type: 'daily' },
  mode: r.mode,
  people: r.people ?? [],
  start: r.start_date,
});
const fromChore = (c: Omit<Chore, 'id'>, householdId: string) => ({
  household_id: householdId,
  name: c.name.trim(),
  freq_type: c.freq.type,
  days: c.freq.type === 'weekly' ? c.freq.days : [],
  every: c.freq.type === 'interval' ? c.freq.every : 1,
  mode: c.mode,
  people: c.people,
  start_date: c.start,
});

function useProvideHousehold() {
  const [s, setS] = useState<State>(empty);
  const [day, setDay] = useState(today);
  const latestLoad = useRef(0);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    if (!isConfigured) return setS({ ...empty, status: 'unconfigured' });
    const n = ++latestLoad.current;
    const apply: typeof setS = (v) => { if (n === latestLoad.current) setS(v); };   // ignore out-of-date answers
    setS((prev) => (prev.status === 'error' ? { ...prev, status: 'loading' } : prev));
    try {
      const userId = await ensureSignedIn();
      const { data: mine, error: e1 } = await supabase.from('members').select('id, household_id').eq('user_id', userId).maybeSingle();
      if (e1) throw e1;
      if (!mine) return apply({ ...empty, status: 'ready', userId });
      const hid = mine.household_id as string;
      const since = addDays(today(), -7);
      const [h, m, c, d, b, p] = await Promise.all([
        supabase.from('households').select('id, name, invite_code, currency').eq('id', hid).single(),
        supabase.from('members').select('id, name, user_id, left_at').eq('household_id', hid).order('created_at'),
        supabase.from('chores').select('*').eq('household_id', hid).order('created_at'),
        supabase.from('chore_done').select('chore_id, date').eq('household_id', hid).gte('date', since),
        supabase.from('buys').select('*').eq('household_id', hid).order('date', { ascending: false }),
        supabase.from('payments').select('*').eq('household_id', hid).order('date', { ascending: false }),
      ]);
      const err = [h, m, c, d, b, p].find((r) => r.error)?.error;
      if (err) throw err;
      apply({
        status: 'ready',
        userId,
        me: mine.id,
        household: { id: h.data!.id, name: h.data!.name, inviteCode: h.data!.invite_code, currency: h.data!.currency },
        members: m.data!.map((r) => ({ id: r.id, name: r.name, userId: r.user_id, left: !!r.left_at })),
        chores: c.data!.map(toChore),
        done: new Set(d.data!.map((r) => doneKey(r.chore_id, r.date))),
        buys: b.data!.map((r) => ({ id: r.id, item: r.item, amount: r.amount_cents, paidBy: r.paid_by, split: r.split, date: r.date })),
        payments: p.data!.map((r) => ({ id: r.id, from: r.from_member, to: r.to_member, amount: r.amount_cents, date: r.date })),
      });
    } catch (e: any) {
      // The check only runs when there's no account, so don't leave an old house on screen.
      const needsCheck = e instanceof CaptchaError;
      apply((prev) => ({ ...prev, status: prev.status === 'ready' && !needsCheck ? 'ready' : 'error', error: e?.message ?? String(e), needsCheck }));
    }
  }, []);

  const refreshSoon = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(load, 250);
  }, [load]);

  useEffect(() => { load(); }, [load]);

  // Coming back to the app: catch up on anything missed while it was asleep.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      setDay(today());
      refreshSoon();
    });
    return () => sub.remove();
  }, [refreshSoon]);

  // Left open overnight: roll over to the new day just after midnight.
  useEffect(() => {
    const timer = setTimeout(() => { setDay(today()); refreshSoon(); }, parseDay(addDays(day, 1)).getTime() - Date.now() + 1000);
    return () => clearTimeout(timer);
  }, [day, refreshSoon]);

  // Everyone who lives here now. `members` also has people who moved out, for names and balances.
  const housemates = useMemo(() => s.members.filter((m) => !m.left), [s.members]);

  // Live updates: any change by a housemate reloads the house.
  const hid = s.household?.id;
  useEffect(() => {
    if (!hid) return;
    const ch = supabase.channel(`house:${hid}`);
    for (const table of ['members', 'chores', 'chore_done', 'buys', 'payments']) {
      ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `household_id=eq.${hid}` }, refreshSoon);
    }
    ch.on('postgres_changes', { event: '*', schema: 'public', table: 'households', filter: `id=eq.${hid}` }, refreshSoon);
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [hid, refreshSoon]);

  // Keep the chore reminders in step with the chores.
  useEffect(() => {
    if (s.status !== 'ready') return;
    (s.me ? syncReminders(s.me, s.chores, housemates, s.done) : clearReminders()).catch(() => {});
  }, [s.status, s.me, s.chores, housemates, s.done, day]);

  // ---------- actions ----------
  const run = useCallback(async (p: PromiseLike<{ error: any }>) => {
    const { error } = await p;
    if (error) {
      // Two people can pick the same name at the same moment; the database lets only one through.
      const nameTaken = error.code === '23505' && error.message?.includes('members_name_per_house');
      Alert.alert('That didn’t save', nameTaken ? 'Someone in this house already has that name. Try adding a last initial.' : error.message ?? String(error));
      return false;
    }
    refreshSoon();
    return true;
  }, [refreshSoon]);

  const toggleDone = useCallback(async (choreId: string, date: string) => {
    if (!s.household) return;
    const key = doneKey(choreId, date);
    const wasDone = s.done.has(key);
    setS((prev) => {                         // optimistic
      const done = new Set(prev.done);
      if (wasDone) done.delete(key);
      else done.add(key);
      return { ...prev, done };
    });
    const ok = await run(
      wasDone
        ? supabase.from('chore_done').delete().eq('chore_id', choreId).eq('date', date)
        : supabase.from('chore_done').upsert({ household_id: s.household.id, chore_id: choreId, date, done_by: s.me }),
    );
    if (!ok) load();
  }, [s.household, s.done, s.me, run, load]);

  const hidOrThrow = () => {
    if (!s.household) throw new Error('No household');
    return s.household.id;
  };

  return {
    ...s,
    day,
    housemates,
    money: (cents: number) => formatMoney(cents, s.household?.currency ?? DEFAULT_CURRENCY),
    reload: load,
    toggleDone,
    saveChore: (c: Omit<Chore, 'id'> & { id?: string }) =>
      run(c.id
        ? supabase.from('chores').update(fromChore(c, hidOrThrow())).eq('id', c.id)
        : supabase.from('chores').insert(fromChore(c, hidOrThrow()))),
    deleteChore: (id: string) => run(supabase.from('chores').delete().eq('id', id)),
    addBuy: (b: Omit<Buy, 'id'>) =>
      run(supabase.from('buys').insert({ household_id: hidOrThrow(), item: b.item.trim(), amount_cents: b.amount, paid_by: b.paidBy, split: b.split, date: b.date })),
    deleteBuy: (id: string) => run(supabase.from('buys').delete().eq('id', id)),
    recordPayment: (p: Omit<Payment, 'id'>) =>
      run(supabase.from('payments').insert({ household_id: hidOrThrow(), from_member: p.from, to_member: p.to, amount_cents: p.amount, date: p.date })),
    deletePayment: (id: string) => run(supabase.from('payments').delete().eq('id', id)),
    addMember: (name: string) => run(supabase.from('members').insert({ household_id: hidOrThrow(), name: name.trim() })),
    removeMember: (id: string) => run(supabase.rpc('remove_member', { member: id })),
    releaseMember: (id: string) => run(supabase.rpc('release_member', { member: id })),
    renameMe: (name: string) => run(supabase.from('members').update({ name: name.trim() }).eq('id', s.me!)),
    renameHousehold: (name: string) => run(supabase.from('households').update({ name: name.trim() }).eq('id', hidOrThrow())),
    setCurrency: (currency: string) => run(supabase.from('households').update({ currency }).eq('id', hidOrThrow())),
    createHousehold: async (houseName: string, myName: string, currency: string) => {
      const ok = await run(supabase.rpc('create_household', { house_name: houseName.trim(), my_name: myName.trim(), house_currency: currency }));
      if (ok) await load();
      return ok;
    },
    previewHousehold: async (code: string): Promise<Preview | null> => {
      const { data, error } = await supabase.rpc('preview_household', { code });
      if (error || !data?.length) return null;
      return {
        householdId: data[0].household_id,
        householdName: data[0].household_name,
        members: data.filter((r: any) => r.member_id).map((r: any) => ({ id: r.member_id, name: r.member_name, claimed: r.claimed })),
      };
    },
    joinHousehold: async (code: string, claimMember: string | null, myName: string) => {
      const ok = await run(supabase.rpc('join_household', { code, claim_member: claimMember, my_name: myName.trim() }));
      if (ok) await load();
      return ok;
    },
    sendFeedback: async (kind: FeedbackKind, message: string) => {
      const { error } = await supabase.from('feedback').insert({
        kind, message: message.trim(), app_version: Constants.expoConfig?.version ?? null, platform: `${Platform.OS} ${Platform.Version}`,
      });
      if (error) Alert.alert('That didn’t send', `Check your connection and try again.\n\n${error.message}`);
      return !error;
    },
    // Also leaves the house: the database does both together.
    deleteAccount: async () => {
      const { error } = await supabase.rpc('delete_my_account');
      if (error) { Alert.alert('Couldn’t delete your account', error.message); return false; }
      await supabase.auth.signOut({ scope: 'local' });
      await load();                       // a fresh anonymous account is made on the next load
      return true;
    },
  };
}

export type HouseholdApi = ReturnType<typeof useProvideHousehold>;
const Ctx = createContext<HouseholdApi | null>(null);

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const api = useProvideHousehold();
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useHousehold() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useHousehold must be inside HouseholdProvider');
  return v;
}

/** Name lookup that never crashes on a removed member. */
export function useNames() {
  const { members } = useHousehold();
  return useMemo(() => {
    const map = new Map(members.map((m) => [m.id, m.name]));
    return (id: string | null | undefined) => (id && map.get(id)) || 'Someone';
  }, [members]);
}
