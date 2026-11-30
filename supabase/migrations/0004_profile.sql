-- Sprint 3: conditions and medications for the profile page (KAN-46, KAN-47).

-- Conditions are the source of truth. `kind` links a row to an intake checkbox (a concerning
-- condition id or 'eating_disorder'); user-added conditions have no kind.
create table public.conditions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text,
  name text not null check (char_length(name) between 1 and 120),
  status text not null default 'current' check (status in ('current', 'past')),
  since date,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index conditions_user on public.conditions (user_id);

-- Keeps the intake's copy in step, so clearance and calorie rules keep working unchanged.
-- A newly current concerning condition clears any earlier clearance. An eating disorder
-- history counts whether it's current or past.
create function public.sync_intake_conditions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := coalesce(new.user_id, old.user_id);
  v_old text[];
  v_new text[];
begin
  select concerning into v_old from public.intakes where user_id = v_user;
  if not found then
    return null;
  end if;
  select coalesce(array_agg(distinct kind order by kind), '{}') into v_new
    from public.conditions
    where user_id = v_user and status = 'current' and kind is not null and kind <> 'eating_disorder';
  update public.intakes set
    concerning = v_new,
    eating_disorder = exists (select 1 from public.conditions where user_id = v_user and kind = 'eating_disorder'),
    clearance_confirmed_at = case when v_new <@ v_old then clearance_confirmed_at else null end,
    updated_at = now()
  where user_id = v_user;
  if exists (select 1 from public.conditions where user_id = v_user and kind = 'eating_disorder') then
    update public.profiles set calories_enabled = false where id = v_user;
  end if;
  return null;
end;
$$;
revoke execute on function public.sync_intake_conditions() from public, anon, authenticated;
create trigger conditions_sync after insert or update or delete on public.conditions
  for each row execute function public.sync_intake_conditions();

-- Existing intake answers become condition rows.
with labels (kind, name) as (values
  ('heart', 'A heart condition, or chest pain when active'),
  ('dizziness', 'Fainting or dizzy spells'),
  ('blood_pressure', 'High blood pressure that isn''t under control'),
  ('recent_surgery', 'Surgery in the past 12 weeks'),
  ('recent_fracture', 'A broken bone in the past 12 weeks'),
  ('pregnancy', 'Pregnant or gave birth in the past 12 weeks'),
  ('blood_clot', 'A blood clot, now or recently'),
  ('unexplained', 'Unexplained weight loss, fever or night pain'),
  ('diabetes', 'Diabetes with low blood sugar episodes or foot wounds'),
  ('other_told', 'A clinician told you to limit exercise'),
  ('eating_disorder', 'An eating disorder, now or in the past')
)
insert into public.conditions (user_id, kind, name)
select i.user_id, l.kind, l.name
from public.intakes i
join labels l on l.kind = any (i.concerning) or (l.kind = 'eating_disorder' and i.eating_disorder);

-- Medications are a record only. Nothing in the app reads them except the profile and the
-- clinician summary the user chooses to share.
create table public.medications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  dose text check (char_length(dose) <= 80),
  frequency text check (char_length(frequency) <= 80),
  started_on date,
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index medications_user on public.medications (user_id);

alter table public.profiles add column include_medications_in_summary boolean not null default false;

alter table public.conditions enable row level security;
alter table public.medications enable row level security;
revoke all on public.conditions, public.medications from anon, authenticated;
grant select, insert, update, delete on public.conditions, public.medications to authenticated;
create policy conditions_all on public.conditions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy medications_all on public.medications for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
