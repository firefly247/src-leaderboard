begin;

alter table rowing_quiz.test_attempts add column selections smallint[];

create or replace function public.rowing_test_history(p_attempt_id uuid default null, p_answers smallint[] default null)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  member_id uuid := auth.uid();
  access_settings jsonb := public.rowing_test_visibility();
  member_name text;
  stored_score smallint;
begin
  if (access_settings->>'canOpen') is distinct from 'true' then
    return access_settings;
  end if;

  select player_name into member_name from public.club_accounts where user_id = member_id;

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

    insert into rowing_quiz.test_attempts (user_id, attempt_id, score, selections)
      select member_id, p_attempt_id, sum(answer)::smallint, p_answers from unnest(p_answers) as answer
      on conflict (user_id, attempt_id) do nothing;

    select a.score into strict stored_score from rowing_quiz.test_attempts a
      where a.user_id = member_id and a.attempt_id = p_attempt_id;
  end if;

  return access_settings || jsonb_build_object('memberName', member_name, 'score', stored_score);
end;
$$;

create view rowing_quiz.test_best_attempts as
  select distinct on (a.user_id) c.player_name, a.score, a.selections
  from rowing_quiz.test_attempts a
  join public.club_accounts c on c.user_id = a.user_id
  where c.player_name is not null
  order by a.user_id, a.score desc, a.completed_at desc, a.attempt_id desc;

revoke all on rowing_quiz.test_best_attempts from public, anon, authenticated;

create function public.rowing_test_rankings(p_member_name text default null)
returns jsonb language plpgsql stable security definer set search_path = pg_catalog as $$
declare
  access_settings jsonb := public.rowing_test_visibility();
  rankings jsonb;
  member_answers jsonb;
begin
  if (access_settings->>'canOpen') is distinct from 'true' then
    return access_settings;
  end if;

  if p_member_name is null then
    select coalesce(jsonb_agg(jsonb_build_object(
      'name', b.player_name, 'rank', b.rank, 'score', b.score
    ) order by b.rank, b.player_name), '[]'::jsonb) into rankings
    from (
      select player_name, score, rank() over (order by score desc) as rank
      from rowing_quiz.test_best_attempts
    ) b;
    return access_settings || jsonb_build_object('entries', rankings);
  end if;

  select jsonb_build_object('score', score, 'selections', selections) into member_answers
  from rowing_quiz.test_best_attempts where player_name = p_member_name;
  return access_settings || jsonb_build_object('attempt', member_answers);
end;
$$;

revoke all on function public.rowing_test_rankings(text) from public, anon, authenticated;
grant execute on function public.rowing_test_rankings(text) to authenticated;

notify pgrst, 'reload schema';

commit;
