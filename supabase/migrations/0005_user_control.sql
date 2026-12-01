-- User control over sessions (KAN-50, KAN-51).

-- Sessions per day and exercise days. Null means "use the default": one a day, or the clinician's
-- daily count for rehab. Code caps these, so a choice can only lower what's allowed.
alter table public.profiles
  add column sessions_per_day int check (sessions_per_day between 1 and 10),
  add column exercise_days int[] check (exercise_days <@ array[0, 1, 2, 3, 4, 5, 6] and cardinality(exercise_days) between 1 and 7);

-- Favorite and hidden exercises. Prescribed exercises aren't library entries, so they can't be hidden.
create table public.exercise_prefs (
  user_id uuid not null references auth.users (id) on delete cascade,
  exercise_id text not null references public.exercises (id) on delete cascade,
  pref text not null check (pref in ('favorite', 'hidden')),
  created_at timestamptz not null default now(),
  primary key (user_id, exercise_id)
);

alter table public.exercise_prefs enable row level security;
revoke all on public.exercise_prefs from anon, authenticated;
grant select, insert, update, delete on public.exercise_prefs to authenticated;
create policy exercise_prefs_all on public.exercise_prefs for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
