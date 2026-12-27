begin;

create table public.club_winter_training_members (
  user_id uuid primary key references public.club_accounts(user_id) on delete cascade,
  member_name text not null,
  goal text not null check (char_length(btrim(goal)) between 1 and 300)
);
create table public.club_winter_training_reports (
  user_id uuid not null references public.club_winter_training_members(user_id) on delete cascade,
  week_start date not null check (
    week_start between date '2026-12-28' and date '2027-02-22'
    and extract(isodow from week_start) = 1
  ),
  workouts smallint not null check (workouts between 0 and 99),
  primary key (user_id, week_start)
);

alter table public.club_winter_training_members enable row level security;
alter table public.club_winter_training_reports enable row level security;
revoke all on public.club_winter_training_members, public.club_winter_training_reports from public, anon, authenticated;
grant select, insert, update on public.club_winter_training_members, public.club_winter_training_reports to service_role;

commit;
