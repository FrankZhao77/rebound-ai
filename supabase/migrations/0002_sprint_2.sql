-- Sprint 2: plan history and uploads, intake drafts, progression, detailed logs,
-- weight and calorie logs, reviewer-managed library and rules, reminders, dashboard.

-- Clinician plans: where the text came from, and the uploaded file if any (KAN-10, KAN-35, KAN-36).
alter table public.clinician_plans
  add column source_kind text not null default 'text' check (source_kind in ('text', 'pdf', 'photo')),
  add column source_path text,
  add column superseded_at timestamptz;

create or replace function public.confirm_plan(p_plan_id uuid, p_items jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.clinician_plans set status = 'superseded', superseded_at = now()
    where user_id = (select auth.uid()) and status = 'confirmed' and id <> p_plan_id;
  update public.clinician_plans
    set status = 'confirmed', items = p_items, confirmed_at = now()
    where id = p_plan_id and user_id = (select auth.uid()) and status = 'draft';
  if not found then
    raise exception 'Plan not found' using errcode = 'P0002';
  end if;
end;
$$;

-- Intake drafts let people save partway (KAN-34). Extra intake fields support pacing and weight goals.
create table public.intake_drafts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  answers jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.intakes
  add column activity_level text not null default 'some' check (activity_level in ('low', 'some', 'active')),
  add column eating_disorder boolean not null default false,
  add column current_weight_lbs numeric(5, 1) check (current_weight_lbs between 50 and 1000),
  add column goal_weight_lbs numeric(5, 1) check (goal_weight_lbs between 50 and 1000),
  add column goal_weeks int check (goal_weeks between 1 and 520);

alter table public.profiles add column calories_enabled boolean not null default false;

-- Check-ins keep the quick inputs (KAN-37).
alter table public.checkins
  add column energy text check (energy in ('low', 'ok', 'high')),
  add column soreness text check (soreness in ('none', 'mild', 'moderate', 'high')),
  add column keep_easy boolean not null default false;

alter table public.sessions
  add column kind text not null default 'coach' check (kind in ('coach', 'fallback', 'repeat')),
  add column reason text,
  add column level int;

-- Detailed logs (KAN-39) and swaps (KAN-15).
alter table public.exercise_logs drop constraint exercise_logs_status_check;
alter table public.exercise_logs
  add constraint exercise_logs_status_check check (status in ('done', 'skipped', 'modified', 'swapped')),
  add column effort int check (effort between 1 and 10),
  add column note text check (char_length(note) <= 500),
  add column updated_at timestamptz;

-- Library levels, app edits and withdrawal (KAN-23, KAN-40).
alter table public.exercises drop constraint exercises_status_check;
alter table public.exercises
  add constraint exercises_status_check check (status in ('pending', 'approved', 'withdrawn')),
  add column level int not null default 1 check (level between 1 and 3),
  add column edited_in_app boolean not null default false;

-- Progression level per user. Only the server writes it, so the pacing rules can't be skipped.
create table public.progression (
  user_id uuid primary key references auth.users (id) on delete cascade,
  level int not null check (level between 1 and 3),
  changed_at timestamptz not null default now(),
  reason text not null
);

create table public.weight_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  weight_lbs numeric(5, 1) not null check (weight_lbs between 50 and 1000),
  logged_on date not null default current_date,
  created_at timestamptz not null default now()
);

create table public.food_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  calories int not null check (calories between 0 and 5000),
  logged_on date not null,
  created_at timestamptz not null default now()
);

-- Reviewer-editable safety settings (KAN-40). The code's built-in rules always apply too.
create table public.safety_settings (
  id int primary key default 1 check (id = 1),
  default_pain_limit int not null default 4 check (default_pain_limit between 2 and 6),
  updated_by text,
  updated_at timestamptz not null default now()
);
insert into public.safety_settings (id) values (1);

create table public.urgent_phrases (
  id uuid primary key default gen_random_uuid(),
  phrase text not null unique check (char_length(phrase) between 3 and 80),
  added_by text not null,
  created_at timestamptz not null default now()
);

-- Reminders (KAN-27).
create table public.reminder_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  enabled boolean not null default false,
  days int[] not null default '{1,2,3,4,5}' check (days <@ array[0, 1, 2, 3, 4, 5, 6]),
  time_of_day text not null default '18:00' check (time_of_day ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  timezone text not null default 'America/Chicago',
  push boolean not null default true,
  email boolean not null default false,
  last_sent_on date
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

-- AI call outcomes for the dashboard (KAN-43).
alter table public.ai_calls add column status text not null default 'pending' check (status in ('pending', 'ok', 'error'));

-- Reviewer functions.
create function public.withdraw_exercise(p_id text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_reviewer() then
    raise exception 'Only a reviewer can withdraw exercises' using errcode = '42501';
  end if;
  update public.exercises set status = 'withdrawn', updated_at = now() where id = p_id;
end;
$$;

-- Saves a reviewer's edit as a new version, approved by that reviewer.
create function public.edit_exercise(p_id text, p_fields jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text;
begin
  select display_name into v_name from public.reviewers where user_id = (select auth.uid());
  if v_name is null then
    raise exception 'Only a reviewer can edit exercises' using errcode = '42501';
  end if;
  update public.exercises set
    name = p_fields ->> 'name',
    dose = p_fields ->> 'dose',
    minutes = (p_fields ->> 'minutes')::int,
    level = (p_fields ->> 'level')::int,
    steps = array(select jsonb_array_elements_text(p_fields -> 'steps')),
    easier = p_fields ->> 'easier',
    stop_when = p_fields ->> 'stop_when',
    contraindications = array(select jsonb_array_elements_text(p_fields -> 'contraindications')),
    movement_tags = array(select jsonb_array_elements_text(p_fields -> 'movement_tags')),
    version = version + 1,
    edited_in_app = true,
    status = 'approved',
    reviewed_by = (select auth.uid()),
    reviewer_name = v_name,
    reviewed_at = now(),
    updated_at = now()
  where id = p_id;
end;
$$;

create function public.dashboard_stats(p_days int default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_since timestamptz := now() - make_interval(days => p_days);
begin
  if not public.is_reviewer() then
    raise exception 'Only a reviewer can see the dashboard' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'flags', (select coalesce(jsonb_object_agg(kind, n), '{}') from
      (select kind, count(*) n from public.safety_events where created_at >= v_since group by kind) s),
    'blocked', (select coalesce(jsonb_object_agg(code, n), '{}') from
      (select unnest(rule_codes) code, count(*) n from public.safety_events
        where kind = 'restriction_violation' and created_at >= v_since group by 1) b),
    'ai', (select jsonb_build_object(
        'calls', count(*), 'errors', count(*) filter (where status = 'error'),
        'cost', coalesce(sum(cost_usd), 0)) from public.ai_calls where created_at >= v_since),
    'month_cost', (select coalesce(sum(cost_usd), 0) from public.ai_calls where created_at >= date_trunc('month', now())),
    'per_user', (select coalesce(jsonb_agg(u order by u.cost desc), '[]') from
      (select left(user_id::text, 8) as user_ref, count(*) as calls, sum(cost_usd) as cost
        from public.ai_calls where created_at >= v_since group by user_id) u),
    'users', (select count(*) from public.profiles),
    'sessions', (select count(*) from public.sessions where created_at >= v_since)
  );
end;
$$;

revoke execute on function public.withdraw_exercise(text), public.edit_exercise(text, jsonb), public.dashboard_stats(int) from public, anon;
grant execute on function public.withdraw_exercise(text), public.edit_exercise(text, jsonb), public.dashboard_stats(int) to authenticated;

-- Access rules.
alter table public.intake_drafts enable row level security;
alter table public.progression enable row level security;
alter table public.weight_logs enable row level security;
alter table public.food_logs enable row level security;
alter table public.safety_settings enable row level security;
alter table public.urgent_phrases enable row level security;
alter table public.reminder_prefs enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.intake_drafts, public.progression, public.weight_logs, public.food_logs,
  public.safety_settings, public.urgent_phrases, public.reminder_prefs, public.push_subscriptions from anon, authenticated;

grant select, insert, update, delete on public.intake_drafts to authenticated;
create policy drafts_all on public.intake_drafts for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select on public.progression to authenticated;
create policy progression_select on public.progression for select to authenticated using (user_id = (select auth.uid()));

grant select, insert, delete on public.weight_logs to authenticated;
create policy weight_all on public.weight_logs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Food logs can only be written while calorie tracking is on and no eating disorder history is reported.
grant select, insert, delete on public.food_logs to authenticated;
create policy food_select on public.food_logs for select to authenticated using (user_id = (select auth.uid()));
create policy food_delete on public.food_logs for delete to authenticated using (user_id = (select auth.uid()));
create policy food_insert on public.food_logs for insert to authenticated with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.profiles where id = (select auth.uid()) and calories_enabled)
  and not exists (select 1 from public.intakes where user_id = (select auth.uid()) and eating_disorder)
);

grant select on public.safety_settings, public.urgent_phrases to authenticated;
grant update on public.safety_settings to authenticated;
grant insert, delete on public.urgent_phrases to authenticated;
create policy settings_select on public.safety_settings for select to authenticated using (true);
create policy settings_update on public.safety_settings for update to authenticated
  using ((select public.is_reviewer())) with check ((select public.is_reviewer()));
create policy phrases_select on public.urgent_phrases for select to authenticated using (true);
create policy phrases_insert on public.urgent_phrases for insert to authenticated with check ((select public.is_reviewer()));
create policy phrases_delete on public.urgent_phrases for delete to authenticated using ((select public.is_reviewer()));

grant select, insert, update on public.reminder_prefs to authenticated;
create policy reminders_all on public.reminder_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

grant select, insert, delete on public.push_subscriptions to authenticated;
create policy push_all on public.push_subscriptions for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Uploaded clinician documents, private to their owner (KAN-35, KAN-36).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plan-uploads', 'plan-uploads', false, 10485760,
  array['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;

create policy uploads_select on storage.objects for select to authenticated
  using (bucket_id = 'plan-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy uploads_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'plan-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy uploads_delete on storage.objects for delete to authenticated
  using (bucket_id = 'plan-uploads' and (storage.foldername(name))[1] = (select auth.uid())::text);
