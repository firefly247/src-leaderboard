begin;

create schema rowing_quiz;
revoke all on schema rowing_quiz from public, anon, authenticated;

create table rowing_quiz.event (
  id boolean primary key default true check (id),
  opens_at timestamptz,
  closes_at timestamptz,
  admin_only boolean not null default true,
  check (admin_only or (opens_at is not null and closes_at is not null and closes_at > opens_at))
);

insert into rowing_quiz.event default values;

create table rowing_quiz.questions (
  id smallint primary key check (id between 1 and 30),
  category text not null check (category in ('rowing', 'club')),
  prompt text not null,
  choices text[] not null check (cardinality(choices) = 4),
  answer integer not null check (answer between 0 and 3),
  explanation text not null,
  difficulty text not null check (difficulty in ('쉬움', '보통', '어려움')),
  image text not null,
  sources text[] not null
);

create table rowing_quiz.attempts (
  user_id uuid not null,
  is_preview boolean not null,
  player_name text not null,
  nickname text not null,
  question_ids smallint[] not null check (cardinality(question_ids) = 30),
  salt uuid not null default gen_random_uuid(),
  started_at timestamptz not null,
  question_at timestamptz not null,
  steps integer not null default 0 check (steps between 0 and 30),
  correct integer not null default 0 check (correct between 0 and steps),
  total_ms integer not null default 0 check (total_ms between 0 and 300000),
  finished_at timestamptz,
  primary key (user_id, is_preview),
  unique (player_name, is_preview)
);

create unique index rowing_quiz_nickname on rowing_quiz.attempts (is_preview, lower(nickname));
create index rowing_quiz_finish_order on rowing_quiz.attempts
  (is_preview, correct desc, total_ms, finished_at, user_id) where finished_at is not null;

create table rowing_quiz.answers (
  user_id uuid not null,
  is_preview boolean not null,
  step integer not null check (step between 1 and 30),
  choice integer check (choice between 0 and 3),
  elapsed_ms integer not null check (elapsed_ms between 0 and 10000),
  primary key (user_id, is_preview, step),
  foreign key (user_id, is_preview) references rowing_quiz.attempts(user_id, is_preview) on delete cascade
);

alter table rowing_quiz.event enable row level security;
alter table rowing_quiz.questions enable row level security;
alter table rowing_quiz.attempts enable row level security;
alter table rowing_quiz.answers enable row level security;
revoke all on all tables in schema rowing_quiz from public, anon, authenticated;

create function rowing_quiz.choice_order(p_salt uuid, p_id smallint)
returns integer[] language sql immutable strict set search_path = pg_catalog as $$
  select array_agg(i order by md5(p_salt::text || ':' || p_id::text || ':' || i::text), i)
  from generate_series(0, 3) i
$$;

create function public.rowing_quiz_2026(
  p_action text, p_nickname text default null, p_step integer default null,
  p_choice integer default null, p_page integer default 0
) returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  actor uuid := auth.uid();
  received_at timestamptz := statement_timestamp();
  club_name text;
  is_admin boolean := false;
  event_row rowing_quiz.event%rowtype;
  attempt rowing_quiz.attempts%rowtype;
  question rowing_quiz.questions%rowtype;
  option_order integer[];
  page integer := least(greatest(coalesce(p_page, 0), 0), 1000);
  phase text;
  preview_mode boolean;
  release_at timestamptz;
  context jsonb;
  entries jsonb;
  review jsonb;
  selected integer;
  elapsed integer;
  score_rank bigint;
  expires_at timestamptz;
begin
  if p_action is null or p_action not in ('status', 'start', 'answer', 'leaderboard', 'admin') then
    raise exception 'quiz_invalid_action';
  end if;
  select player_name, role = 'admin' into club_name, is_admin
    from public.club_accounts where user_id = actor;
  select * into event_row from rowing_quiz.event where id;
  preview_mode := coalesce(event_row.admin_only, true);
  if preview_mode and is_admin is distinct from true then
    if p_action = 'status' then
      return jsonb_build_object('phase', 'locked', 'signedIn', actor is not null);
    end if;
    raise exception 'quiz_preview_required';
  end if;
  if preview_mode then club_name := coalesce(club_name, actor::text); end if;
  release_at := event_row.closes_at + interval '10 minutes';
  phase := case
    when event_row.id is null then 'unscheduled'
    when preview_mode then 'preview'
    when received_at < event_row.opens_at then 'scheduled'
    when received_at < event_row.closes_at then 'open'
    else 'closed' end;
  context := jsonb_build_object('phase', phase, 'opensAt', event_row.opens_at,
    'closesAt', event_row.closes_at, 'reviewAt', release_at, 'signedIn', actor is not null,
    'eligible', club_name is not null, 'admin', coalesce(is_admin, false), 'preview', preview_mode);

  if p_action = 'leaderboard' then
    select coalesce(jsonb_agg(to_jsonb(row) order by row.rank, row.finished, row.user_id), '[]') into entries
    from (
      select * from (
        select rank() over (order by correct desc, total_ms) as rank, nickname,
          round(correct * 100.0 / 30)::integer as score, total_ms as "totalMs",
          finished_at as finished, user_id
        from rowing_quiz.attempts where is_preview = preview_mode and finished_at is not null
      ) ranked order by rank, finished, user_id limit 26 offset page * 25
    ) row;
    select coalesce(jsonb_agg(value - 'user_id' - 'finished' order by ord), '[]') into entries
      from jsonb_array_elements(entries) with ordinality a(value, ord);
    return context || jsonb_build_object('entries', entries);
  end if;

  if p_action = 'admin' then
    if is_admin is distinct from true then raise exception 'quiz_admin_required'; end if;
    select coalesce(jsonb_agg(to_jsonb(row) - 'user_id' order by row."startedAt" desc, row.user_id), '[]') into entries
    from (
      select user_id, case when player_name = user_id::text then '관리자' else player_name end as "memberName",
        nickname, steps, correct, total_ms as "totalMs",
        case when finished_at is not null then round(correct * 100.0 / 30)::integer end as score,
        started_at as "startedAt", finished_at as "finishedAt",
        case when finished_at is not null then 'finished'
          when received_at >= started_at + interval '10 minutes' then 'expired'
          else 'active' end as state
      from rowing_quiz.attempts where is_preview = preview_mode
      order by started_at desc, user_id limit 26 offset page * 25
    ) row;
    return context || jsonb_build_object('entries', entries);
  end if;

  if club_name is null then
    if p_action = 'status' then return context; end if;
    raise exception 'quiz_member_required';
  end if;

  select * into attempt from rowing_quiz.attempts where user_id = actor and is_preview = preview_mode for update;
  if not found and p_action = 'start' then
    if phase not in ('open', 'preview') then raise exception 'quiz_closed'; end if;
    p_nickname := btrim(p_nickname);
    if p_nickname is null or (p_nickname collate "C") !~ '^[a-zA-Z0-9가-힣 _-]{2,16}$' then
      raise exception 'quiz_invalid_nickname';
    end if;
    if (select count(*) from rowing_quiz.questions where category = 'rowing') <> 20
      or (select count(*) from rowing_quiz.questions where category = 'club') <> 10 then
      raise exception 'quiz_unavailable';
    end if;
    insert into rowing_quiz.attempts
      (user_id, is_preview, player_name, nickname, started_at, question_at, question_ids)
    select actor, preview_mode, club_name, p_nickname, clock_timestamp(), clock_timestamp(), array_agg(id order by random())
      from rowing_quiz.questions
    on conflict do nothing;
    select * into attempt from rowing_quiz.attempts where user_id = actor and is_preview = preview_mode for update;
    if not found then
      if exists (select 1 from rowing_quiz.attempts where player_name = club_name and is_preview = preview_mode) then
        raise exception 'quiz_already_entered';
      end if;
      raise exception 'quiz_nickname_taken';
    end if;
  end if;
  if attempt.user_id is null then
    return context || jsonb_build_object('state', 'ready');
  end if;
  if attempt.player_name <> club_name then raise exception 'quiz_member_changed'; end if;

  expires_at := attempt.started_at + interval '10 minutes';
  if attempt.finished_at is null then
    if clock_timestamp() >= expires_at then
      return context || jsonb_build_object('state', 'expired');
    end if;
    select * into strict question from rowing_quiz.questions where id = attempt.question_ids[attempt.steps + 1];
    option_order := rowing_quiz.choice_order(attempt.salt, question.id);
    elapsed := floor(greatest(0, extract(epoch from received_at - attempt.question_at) * 1000));

    -- Status also advances a timed-out question when resuming after a refresh.
    -- A retry for an older step always returns the current question.
    if (p_action = 'answer' and p_step = attempt.steps + 1
        and received_at >= attempt.question_at and (p_choice is not null or elapsed >= 10000))
       or (p_action = 'status' and elapsed >= 10000) then
      if p_choice is not null and p_action = 'answer' and p_choice not between 0 and 3 then
        raise exception 'quiz_invalid_choice';
      end if;
      if elapsed < 10000 then selected := option_order[p_choice + 1]; end if;
      elapsed := least(elapsed, 10000);
      insert into rowing_quiz.answers (user_id, is_preview, step, choice, elapsed_ms)
        values (actor, preview_mode, attempt.steps + 1, selected, elapsed);
      update rowing_quiz.attempts set steps = steps + 1,
        correct = correct + case when selected = question.answer then 1 else 0 end,
        total_ms = total_ms + elapsed, question_at = clock_timestamp(),
        finished_at = case when steps = 29 then clock_timestamp() end
        where user_id = actor and is_preview = preview_mode returning * into attempt;
      if attempt.finished_at is null then
        select * into strict question from rowing_quiz.questions where id = attempt.question_ids[attempt.steps + 1];
        option_order := rowing_quiz.choice_order(attempt.salt, question.id);
      end if;
    end if;
  end if;

  if attempt.finished_at is not null then
    select 1 + count(*) into score_rank from rowing_quiz.attempts
    where is_preview = preview_mode and finished_at is not null and (correct > attempt.correct
      or (correct = attempt.correct and total_ms < attempt.total_ms));
    if preview_mode or received_at >= release_at then
      select jsonb_agg(jsonb_build_object('prompt', q.prompt, 'selected', q.choices[a.choice + 1],
        'answer', q.choices[q.answer + 1], 'correct', coalesce(a.choice = q.answer, false),
        'explanation', q.explanation, 'difficulty', q.difficulty, 'sources', q.sources) order by a.step)
      into review from rowing_quiz.answers a join rowing_quiz.questions q on q.id = attempt.question_ids[a.step]
      where a.user_id = actor and a.is_preview = preview_mode;
    end if;
    return context || jsonb_build_object('state', 'finished', 'nickname', attempt.nickname,
      'score', round(attempt.correct * 100.0 / 30)::integer, 'correct', attempt.correct,
      'totalMs', attempt.total_ms, 'rank', score_rank, 'review', review);
  end if;

  return context || jsonb_build_object('state', 'active', 'step', attempt.steps + 1,
    'remainingMs', greatest(0, floor(extract(epoch from
      (least(attempt.question_at + interval '10 seconds', expires_at) - clock_timestamp())) * 1000)),
    'question', jsonb_build_object('prompt', question.prompt, 'category', question.category,
      'image', question.image, 'choices', to_jsonb(array[
        question.choices[option_order[1] + 1], question.choices[option_order[2] + 1],
        question.choices[option_order[3] + 1], question.choices[option_order[4] + 1]
      ])));
end;
$$;

revoke all on function rowing_quiz.choice_order(uuid, smallint) from public, anon, authenticated;
revoke all on function public.rowing_quiz_2026(text, text, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.rowing_quiz_2026(text, text, integer, integer, integer) to anon, authenticated;

commit;
