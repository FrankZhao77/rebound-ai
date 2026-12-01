-- Users' own routines (KAN-52) and personal details (KAN-53).

-- A routine is an ordered list of library exercise ids. Doses always come from the library, and
-- every run is rechecked against that day's rules in code.
create table public.user_routines (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  exercise_ids text[] not null check (cardinality(exercise_ids) between 1 and 12),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index user_routines_user on public.user_routines (user_id);

alter table public.sessions drop constraint sessions_kind_check;
alter table public.sessions add constraint sessions_kind_check check (kind in ('coach', 'fallback', 'repeat', 'routine'));

-- Personal and contact details. A record only: nothing in the app reads them except the profile
-- and the clinician summary, and only when the user chooses to include them there.
create table public.personal_details (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) <= 120),
  preferred_name text check (char_length(preferred_name) <= 60),
  date_of_birth date check (date_of_birth between '1900-01-01' and current_date),
  sex text check (char_length(sex) <= 40),
  phone text check (char_length(phone) <= 30),
  address text check (char_length(address) <= 300),
  preferred_language text check (char_length(preferred_language) <= 40),
  allergies text check (char_length(allergies) <= 500),
  emergency_name text check (char_length(emergency_name) <= 120),
  emergency_relationship text check (char_length(emergency_relationship) <= 60),
  emergency_phone text check (char_length(emergency_phone) <= 30),
  clinician_name text check (char_length(clinician_name) <= 120),
  clinic_name text check (char_length(clinic_name) <= 120),
  clinician_phone text check (char_length(clinician_phone) <= 30),
  include_in_summary boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.user_routines enable row level security;
alter table public.personal_details enable row level security;
revoke all on public.user_routines, public.personal_details from anon, authenticated;
grant select, insert, update, delete on public.user_routines, public.personal_details to authenticated;
create policy user_routines_all on public.user_routines for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy personal_details_all on public.personal_details for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
