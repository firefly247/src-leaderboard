begin;

alter table public.club_winter_training_reports
  add column strength smallint check (strength between 0 and 99),
  add column skill smallint check (skill between 0 and 99),
  add column endurance smallint check (endurance between 0 and 99),
  drop constraint club_winter_training_reports_workouts_check,
  add constraint club_winter_training_reports_workouts_check check (workouts between 0 and 297),
  add constraint club_winter_training_reports_category_total_check check (
    (num_nonnulls(strength, skill, endurance) = 0 and workouts <= 99)
    or (num_nonnulls(strength, skill, endurance) = 3 and workouts = strength + skill + endurance)
  );

commit;
