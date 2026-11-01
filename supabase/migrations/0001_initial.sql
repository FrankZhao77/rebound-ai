-- Rebound AI schema. Every user-owned table has row level security, so one user
-- can never read another user's records, whatever the app code does.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  tracks text[] not null default '{}',
  notice_accepted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint profiles_tracks_valid check (tracks <@ array['rehab', 'prehab', 'weight']::text[])
);

-- Reviewers are assigned by the team with `npm run reviewer:add`. No client can write here.
create table public.reviewers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  created_at timestamptz not null default now()
);

create table public.intakes (
  user_id uuid primary key references auth.users (id) on delete cascade,
  health_history text not null default '',
  concerning text[] not null default '{}',
  baseline text not null default '',
  goals text not null default '',
  equipment text[] not null default '{}',
  days_per_week int not null check (days_per_week between 1 and 7),
  minutes_per_session int not null check (minutes_per_session between 5 and 120),
  clearance_confirmed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.clinician_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source_text text not null,
  items jsonb not null default '[]',
  status text not null default 'draft' check (status in ('draft', 'confirmed', 'superseded')),
  created_at timestamptz not null default now(),
  confirmed_at timestamptz
);
create unique index clinician_plans_one_confirmed on public.clinician_plans (user_id) where status = 'confirmed';

create table public.exercises (
  id text primary key,
  version int not null default 1,
  name text not null,
  category text not null,
  body_areas text[] not null,
  movement_tags text[] not null,
  contraindications text[] not null,
  equipment text[] not null default '{}',
  minutes int not null check (minutes > 0),
  dose text not null,
  steps text[] not null,
  easier text not null,
  stop_when text not null,
  low_intensity boolean not null default false,
  content_hash text not null,
  status text not null default 'pending' check (status in ('pending', 'approved')),
  reviewed_by uuid references auth.users (id) on delete set null,
  reviewer_name text,
  reviewed_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.checkins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  minutes int,
  pain_score int check (pain_score between 0 and 10),
  outcome text not null,
  created_at timestamptz not null default now()
);

create table public.sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  checkin_id uuid references public.checkins (id) on delete set null,
  focus text not null,
  minutes int not null,
  items jsonb not null,
  status text not null default 'active' check (status in ('active', 'stopped', 'complete')),
  stopped_reason text,
  created_at timestamptz not null default now()
);

create table public.exercise_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null references public.sessions (id) on delete cascade,
  item_key text not null,
  item_name text not null,
  status text not null check (status in ('done', 'skipped')),
  pain_score int check (pain_score between 0 and 10),
  logged_at timestamptz not null default now(),
  unique (session_id, item_key)
);
create index exercise_logs_user_time on public.exercise_logs (user_id, logged_at desc);

-- Safety events hold rule codes only, never what the user wrote. They can't be edited or deleted by clients.
create table public.safety_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  rule_codes text[] not null default '{}',
  session_id uuid references public.sessions (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Usage ledger for AI limits. Only the server, through the secret key, can touch it.
create table public.ai_calls (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  input_tokens int,
  output_tokens int,
  cost_usd numeric(10, 6) not null,
  created_at timestamptz not null default now()
);
create index ai_calls_user_time on public.ai_calls (user_id, created_at desc);
create index ai_calls_time on public.ai_calls (created_at desc);

-- A profile for every new account.
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id);
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_reviewer() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.reviewers where user_id = (select auth.uid()));
$$;

-- Names only, shown in the notice so users can see who reviewed the content.
create function public.reviewer_names() returns setof text
language sql stable security definer set search_path = '' as $$
  select display_name from public.reviewers order by created_at;
$$;

create function public.approve_exercise(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  select display_name into v_name from public.reviewers where user_id = (select auth.uid());
  if v_name is null then
    raise exception 'Only a reviewer can approve exercises' using errcode = '42501';
  end if;
  update public.exercises
    set status = 'approved', reviewed_by = (select auth.uid()), reviewer_name = v_name, reviewed_at = now()
    where id = p_id;
end;
$$;

-- Replaces the current confirmed plan in one step, so a user never has two or none mid-change.
create function public.confirm_plan(p_plan_id uuid, p_items jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.clinician_plans set status = 'superseded'
    where user_id = (select auth.uid()) and status = 'confirmed' and id <> p_plan_id;
  update public.clinician_plans
    set status = 'confirmed', items = p_items, confirmed_at = now()
    where id = p_plan_id and user_id = (select auth.uid());
  if not found then
    raise exception 'Plan not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Checks the per-user and overall limits and records the call in one transaction.
-- Returns 'ok', 'user_limit' or 'budget_cap'.
create function public.reserve_ai_call(
  p_user uuid, p_kind text, p_daily_limit int, p_monthly_cap numeric, p_estimate numeric
) returns table (result text, call_id uuid)
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('rebound_ai_calls'));
  if (select coalesce(sum(cost_usd), 0) from public.ai_calls
      where created_at >= date_trunc('month', now())) + p_estimate > p_monthly_cap then
    return query select 'budget_cap'::text, null::uuid;
    return;
  end if;
  if (select count(*) from public.ai_calls
      where user_id = p_user and created_at >= now() - interval '1 day') >= p_daily_limit then
    return query select 'user_limit'::text, null::uuid;
    return;
  end if;
  insert into public.ai_calls (user_id, kind, cost_usd) values (p_user, p_kind, p_estimate)
    returning id into v_id;
  return query select 'ok'::text, v_id;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.reserve_ai_call(uuid, text, int, numeric, numeric) from public, anon, authenticated;
grant execute on function public.reserve_ai_call(uuid, text, int, numeric, numeric) to service_role;
revoke execute on function public.approve_exercise(text) from public, anon;
revoke execute on function public.confirm_plan(uuid, jsonb) from public, anon;
revoke execute on function public.is_reviewer() from public, anon;
revoke execute on function public.reviewer_names() from public, anon;
grant execute on function public.approve_exercise(text), public.confirm_plan(uuid, jsonb),
  public.is_reviewer(), public.reviewer_names() to authenticated;

alter table public.profiles enable row level security;
alter table public.reviewers enable row level security;
alter table public.intakes enable row level security;
alter table public.clinician_plans enable row level security;
alter table public.exercises enable row level security;
alter table public.checkins enable row level security;
alter table public.sessions enable row level security;
alter table public.exercise_logs enable row level security;
alter table public.safety_events enable row level security;
alter table public.ai_calls enable row level security;

-- Start from no access, then grant only what each table needs.
revoke all on all tables in schema public from anon, authenticated;

grant select, update on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy profiles_update on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

grant select, insert, update on public.intakes to authenticated;
create policy intakes_select on public.intakes for select to authenticated using (user_id = (select auth.uid()));
create policy intakes_insert on public.intakes for insert to authenticated with check (user_id = (select auth.uid()));
create policy intakes_update on public.intakes for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update on public.clinician_plans to authenticated;
create policy plans_select on public.clinician_plans for select to authenticated using (user_id = (select auth.uid()));
create policy plans_insert on public.clinician_plans for insert to authenticated with check (user_id = (select auth.uid()));
create policy plans_update on public.clinician_plans for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Only approved entries can reach users. Reviewers also see what still needs review.
grant select on public.exercises to authenticated;
create policy exercises_select on public.exercises for select to authenticated
  using (status = 'approved' or (select public.is_reviewer()));

grant select, insert on public.checkins to authenticated;
create policy checkins_select on public.checkins for select to authenticated using (user_id = (select auth.uid()));
create policy checkins_insert on public.checkins for insert to authenticated with check (user_id = (select auth.uid()));

grant select, insert, update on public.sessions to authenticated;
create policy sessions_select on public.sessions for select to authenticated using (user_id = (select auth.uid()));
create policy sessions_insert on public.sessions for insert to authenticated with check (user_id = (select auth.uid()));
create policy sessions_update on public.sessions for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, update on public.exercise_logs to authenticated;
create policy logs_select on public.exercise_logs for select to authenticated using (user_id = (select auth.uid()));
create policy logs_insert on public.exercise_logs for insert to authenticated with check (user_id = (select auth.uid()));
create policy logs_update on public.exercise_logs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert on public.safety_events to authenticated;
create policy events_select on public.safety_events for select to authenticated using (user_id = (select auth.uid()));
create policy events_insert on public.safety_events for insert to authenticated with check (user_id = (select auth.uid()));
