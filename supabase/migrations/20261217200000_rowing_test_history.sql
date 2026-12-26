begin;

create table rowing_quiz.test_attempts (
  user_id uuid not null references public.club_accounts(user_id) on delete cascade,
  attempt_id uuid not null,
  score smallint not null check (score between 0 and 30),
  completed_at timestamptz not null default clock_timestamp(),
  primary key (user_id, attempt_id)
);

create index test_attempts_latest on rowing_quiz.test_attempts (user_id, completed_at desc, attempt_id desc);

alter table rowing_quiz.test_attempts enable row level security;
revoke all on rowing_quiz.test_attempts from public, anon, authenticated;

create function public.rowing_test_history(p_attempt_id uuid default null, p_answers smallint[] default null)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  member_id uuid := auth.uid();
  access_settings jsonb := public.rowing_test_visibility();
  stored_score smallint;
begin
  if (access_settings->>'canOpen') is distinct from 'true' then
    return access_settings;
  end if;

  if p_attempt_id is null and p_answers is null then
    select a.score into stored_score
      from rowing_quiz.test_attempts a where a.user_id = member_id
      order by a.completed_at desc, a.attempt_id desc limit 1;
  else
    if p_attempt_id is null or p_answers is null or cardinality(p_answers) <> 10
       or array_ndims(p_answers) <> 1
       or exists (select 1 from unnest(p_answers) as answer where answer is null or answer not between 0 and 3) then
      raise exception 'rowing_test_invalid_attempt';
    end if;

    insert into rowing_quiz.test_attempts (user_id, attempt_id, score)
      select member_id, p_attempt_id, sum(answer)::smallint from unnest(p_answers) as answer
      on conflict (user_id, attempt_id) do nothing;

    select a.score into strict stored_score from rowing_quiz.test_attempts a
      where a.user_id = member_id and a.attempt_id = p_attempt_id;
  end if;

  return access_settings || jsonb_build_object('score', stored_score);
end;
$$;

revoke all on function public.rowing_test_history(uuid, smallint[]) from public, anon, authenticated;
grant execute on function public.rowing_test_history(uuid, smallint[]) to authenticated;

notify pgrst, 'reload schema';

commit;
