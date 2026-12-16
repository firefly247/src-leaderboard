begin;

-- Keep the displayed positions stable for all attempts that already exist.
alter table rowing_quiz.attempts add column use_reviewed_choice_order boolean not null default false;
alter table rowing_quiz.attempts alter column use_reviewed_choice_order set default true;

create index rowing_quiz_attempt_salt on rowing_quiz.attempts (salt);

create or replace function rowing_quiz.choice_order(p_salt uuid, p_id smallint)
returns integer[] language sql stable strict set search_path = pg_catalog as $$
  with policy as (
    select p_id in (1, 3, 5, 8, 9, 10, 11, 13) and exists (
      select 1 from rowing_quiz.attempts
      where salt = p_salt and use_reviewed_choice_order and cardinality(question_ids) = 15
    ) as fixed
  )
  select array_agg(i order by
    case when fixed then i::text else md5(p_salt::text || ':' || p_id::text || ':' || i::text) end, i)
  from generate_series(0, 3) i cross join policy
$$;

commit;
