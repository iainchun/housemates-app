-- Housemates database schema
-- Run this in Supabase (safe to run again after an update): Dashboard > SQL Editor > New query > paste > Run.
-- Also turn on Authentication > Sign In / Providers > "Allow anonymous sign-ins".


-- ---------- tables ----------
create table if not exists public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 40),
  invite_code text not null unique,
  created_at  timestamptz not null default now()
);
-- Amounts are never converted; this only decides how they're shown.
alter table public.households add column if not exists currency text not null default 'CAD' check (currency ~ '^[A-Z]{3}$');

create table if not exists public.members (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  user_id      uuid references auth.users(id) on delete set null,   -- null = added by someone, not joined yet
  name         text not null check (char_length(name) between 1 and 24),
  created_at   timestamptz not null default now()
);
-- Set when someone moves out. Their row stays so past shared buys still add up.
alter table public.members add column if not exists left_at timestamptz;
create unique index if not exists members_one_household_per_user on public.members(user_id) where user_id is not null;
create index if not exists members_household on public.members(household_id);
-- No two people in a house with the same name, ignoring capitals. Includes people who moved out, as they're still in balances.
create unique index if not exists members_name_per_house on public.members(household_id, lower(btrim(name)));

create table if not exists public.chores (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  freq_type    text not null check (freq_type in ('daily','weekly','interval')),
  days         int[] not null default '{}',          -- weekly: 0=Sun … 6=Sat
  every        int not null default 1 check (every between 1 and 90),
  mode         text not null check (mode in ('rotate','fixed')),
  people       uuid[] not null default '{}',         -- member ids, in turn order
  start_date   date not null default current_date,
  created_at   timestamptz not null default now()
);
create index if not exists chores_household on public.chores(household_id);

create table if not exists public.chore_done (
  household_id uuid not null references public.households(id) on delete cascade,
  chore_id     uuid not null references public.chores(id) on delete cascade,
  date         date not null,
  done_by      uuid references public.members(id) on delete set null,
  done_at      timestamptz not null default now(),
  primary key (chore_id, date)
);
create index if not exists chore_done_household on public.chore_done(household_id, date);

create table if not exists public.buys (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  item         text not null check (char_length(item) between 1 and 60),
  amount_cents int  not null check (amount_cents > 0),
  paid_by      uuid not null references public.members(id) on delete restrict,
  split        uuid[] not null check (cardinality(split) > 0),
  date         date not null default current_date,
  created_at   timestamptz not null default now()
);
create index if not exists buys_household on public.buys(household_id);

create table if not exists public.payments (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  from_member  uuid not null references public.members(id) on delete restrict,
  to_member    uuid not null references public.members(id) on delete restrict,
  amount_cents int  not null check (amount_cents > 0),
  date         date not null default current_date,
  created_at   timestamptz not null default now()
);
create index if not exists payments_household on public.payments(household_id);

-- Suggestions and bug reports. The app can only add them; read them in the Supabase dashboard.
create table if not exists public.feedback (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid default auth.uid() references auth.users(id) on delete set null,
  kind        text not null check (kind in ('suggestion','bug')),
  message     text not null check (char_length(btrim(message)) between 1 and 1000),
  app_version text check (char_length(app_version) <= 40),
  platform    text check (char_length(platform) <= 40),
  created_at  timestamptz not null default now()
);
create index if not exists feedback_user on public.feedback(user_id);

-- ---------- helpers ----------
create or replace function public.is_member(hid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where household_id = hid and user_id = auth.uid());
$$;

create or replace function public.new_invite_code()
returns text language plpgsql set search_path = public as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';  -- no 0/O/1/I
  code text;
begin
  loop
    code := '';
    for i in 1..6 loop
      code := code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    exit when not exists (select 1 from households where invite_code = code);
  end loop;
  return code;
end $$;

-- Create a household; the caller becomes its first member.
-- House currency is optional so older versions of the app still work.
drop function if exists public.create_household(text, text);
create or replace function public.create_household(house_name text, my_name text, house_currency text default 'CAD')
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then
    raise exception 'You are already in a household';
  end if;
  insert into households (name, invite_code, currency) values (trim(house_name), new_invite_code(), house_currency) returning id into hid;
  insert into members (household_id, user_id, name) values (hid, auth.uid(), trim(my_name));
  return hid;
end $$;

-- See who is in a household before joining (only the unclaimed names are useful).
create or replace function public.preview_household(code text)
returns table (household_id uuid, household_name text, member_id uuid, member_name text, claimed boolean)
language sql stable security definer set search_path = public as $$
  select h.id, h.name, m.id, m.name, m.user_id is not null
  from households h left join members m on m.household_id = h.id
  where h.invite_code = upper(trim(code))
  order by m.created_at;
$$;

-- Join with an invite code: either claim a name someone already added, or add yourself.
create or replace function public.join_household(code text, claim_member uuid, my_name text)
returns uuid language plpgsql security definer set search_path = public as $$
declare hid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from members where user_id = auth.uid()) then
    raise exception 'You are already in a household';
  end if;
  select id into hid from households where invite_code = upper(trim(code));
  if hid is null then raise exception 'No household with that code'; end if;
  if claim_member is not null then
    update members set user_id = auth.uid(), left_at = null
      where id = claim_member and household_id = hid and user_id is null;
    if not found then raise exception 'That name is already taken'; end if;
  else
    if exists (select 1 from members where household_id = hid and lower(btrim(name)) = lower(btrim(my_name))) then
      raise exception 'Someone in this house already has that name. Try adding a last initial.';
    end if;
    insert into members (household_id, user_id, name) values (hid, auth.uid(), trim(my_name));
  end if;
  return hid;
end $$;

-- Marks someone as moved out: off every rotation, name kept for balances.
-- Not security definer, so it only has the rights of whoever calls it.
create or replace function public.move_out(member uuid)
returns void language plpgsql set search_path = public as $$
begin
  update chores set people = array_remove(people, member) where member = any(people);
  update members set user_id = null, left_at = now() where id = member;
end $$;

-- Leave the household (your name stays so shared-buy history still adds up).
create or replace function public.leave_household()
returns void language plpgsql security definer set search_path = public as $$
declare mid uuid;
begin
  select id into mid from members where user_id = auth.uid();
  if mid is not null then perform move_out(mid); end if;
end $$;

-- Take a housemate out of the house. If they're part of any shared buy or
-- payment they're marked as moved out; otherwise they're deleted.
create or replace function public.remove_member(member uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from members where id = member and is_member(household_id)) then
    raise exception 'Not in your household';
  end if;
  perform move_out(member);
  if not exists (select 1 from buys where paid_by = member or member = any(split))
     and not exists (select 1 from payments where member in (from_member, to_member)) then
    delete from members where id = member;
  end if;
end $$;

-- A housemate who reinstalled the app gets a new account: anyone in the house
-- can free up their name so they can claim it again with the invite code.
create or replace function public.release_member(member uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update members set user_id = null
    where id = member and is_member(household_id);
  if not found then raise exception 'Not in your household'; end if;
end $$;

-- App Store rule: people can delete their account from inside the app.
-- Their name stays in the house (user_id becomes null) so balances still add up.
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  perform leave_household();
  delete from auth.users where id = auth.uid();
end $$;

-- ---------- who can call what ----------
-- Supabase is moving to "nothing is exposed unless you grant it", so be explicit.
-- Everyone in the app is signed in (anonymously), so the anon role gets nothing.
do $$
declare f text;
begin
  foreach f in array array[
    'create_household(text, text, text)', 'preview_household(text)', 'join_household(text, uuid, text)',
    'leave_household()', 'release_member(uuid)', 'remove_member(uuid)', 'delete_my_account()'
  ] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke execute on function public.is_member(uuid) from public, anon;
grant execute on function public.is_member(uuid) to authenticated;
revoke all on public.households, public.members, public.chores, public.chore_done, public.buys, public.payments from anon;
grant select, update on public.households to authenticated;
grant select, insert, update, delete on public.members, public.chores, public.chore_done, public.buys, public.payments to authenticated;

-- Feedback is write-only, and the sender and time are filled in by the database.
revoke all on public.feedback from anon, authenticated;
grant insert (kind, message, app_version, platform) on public.feedback to authenticated;

-- ---------- row level security ----------
alter table public.households enable row level security;
alter table public.members    enable row level security;
alter table public.chores     enable row level security;
alter table public.chore_done enable row level security;
alter table public.buys       enable row level security;
alter table public.payments   enable row level security;
alter table public.feedback   enable row level security;

drop policy if exists "read own household" on public.households;
create policy "read own household" on public.households for select using (is_member(id));
drop policy if exists "rename own household" on public.households;
create policy "rename own household" on public.households for update using (is_member(id)) with check (is_member(id));

do $$
declare t text;
begin
  foreach t in array array['members','chores','chore_done','buys','payments'] loop
    execute format('drop policy if exists "household access" on public.%I', t);
    execute format('create policy "household access" on public.%I for all using (is_member(household_id)) with check (is_member(household_id))', t);
  end loop;
end $$;

drop policy if exists "send feedback" on public.feedback;
create policy "send feedback" on public.feedback for insert to authenticated with check (user_id = (select auth.uid()));

-- Members you add by hand can't be given someone else's account.
create or replace function public.members_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  -- Only direct app writes are checked; the functions above run as their owner.
  if current_user <> 'authenticated' then return new; end if;
  if tg_op = 'INSERT' and new.user_id is not null and new.user_id <> auth.uid() then
    raise exception 'Cannot add another account';
  end if;
  if tg_op = 'UPDATE' and new.user_id is distinct from old.user_id then
    raise exception 'Use join_household or leave_household';
  end if;
  return new;
end $$;
drop trigger if exists members_guard on public.members;
create trigger members_guard before insert or update on public.members
  for each row execute function public.members_guard();

-- ---------- live updates ----------
do $$
declare t text;
begin
  foreach t in array array['households','members','chores','chore_done','buys','payments'] loop
    -- Without this, "deleted" events never reach the other phones.
    execute format('alter table public.%I replica identity full', t);
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;
