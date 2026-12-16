begin;

alter table rowing_quiz.attempts
  add column abandoned_at timestamptz,
  add constraint attempts_abandoned_unfinished check (abandoned_at is null or finished_at is null);

-- Keep the RPC signature. The old nickname argument carries the attempt token
-- only for answer and retry requests.
create or replace function public.rowing_quiz_2026(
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
  question_count integer;
  club_question_count integer;
  can_enter boolean;
  next_attempt integer;
  reset_count integer;
begin
  if p_action is null or p_action not in ('status', 'entry', 'start', 'go', 'result', 'answer', 'leaderboard', 'admin', 'retry', 'reset') then
    raise exception 'quiz_invalid_action';
  end if;
  select player_name, role = 'admin' into club_name, is_admin
    from public.club_accounts where user_id = actor;
  -- Serialize entry and reset against in-flight answers for this event.
  if p_action in ('start', 'go', 'retry', 'reset') then
    select * into event_row from rowing_quiz.event where id for update;
  else
    select * into event_row from rowing_quiz.event where id for share;
  end if;
  preview_mode := coalesce(event_row.admin_only, true);
  if preview_mode and is_admin is distinct from true then
    if p_action in ('status', 'entry') then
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
  can_enter := phase in ('open', 'preview');
  select count(*) into question_count from rowing_quiz.questions;
  context := jsonb_build_object('questionCount', question_count, 'phase', phase, 'opensAt', event_row.opens_at,
    'closesAt', event_row.closes_at, 'reviewAt', release_at, 'signedIn', actor is not null,
    'eligible', club_name is not null, 'admin', coalesce(is_admin, false), 'preview', preview_mode);

  if p_action = 'reset' then
    if is_admin is distinct from true then raise exception 'quiz_admin_required'; end if;
    delete from rowing_quiz.attempts where is_preview = preview_mode;
    get diagnostics reset_count = row_count;
    return context || jsonb_build_object('resetCount', reset_count);
  end if;

  if p_action = 'leaderboard' then
    if club_name is null then raise exception 'quiz_member_required'; end if;
    select coalesce(jsonb_agg(to_jsonb(row) order by row.rank, row.finished, row.user_id), '[]') into entries
    from (
      select * from (
        select rank() over (order by correct desc, total_ms) as rank,
          case when player_name = user_id::text then '관리자' else player_name end as "memberName",
          round(correct * 100.0 / cardinality(question_ids))::integer as score, total_ms as "totalMs",
          finished_at as finished, user_id
        from rowing_quiz.best_attempts where is_preview = preview_mode
      ) ranked order by rank, finished, user_id limit 26 offset page * 25
    ) row;
    select coalesce(jsonb_agg((value - 'user_id' - 'finished') || jsonb_build_object('nickname', value->'memberName') order by ord), '[]') into entries
      from jsonb_array_elements(entries) with ordinality a(value, ord);
    return context || jsonb_build_object('entries', entries);
  end if;

  if p_action = 'admin' then
    if is_admin is distinct from true then raise exception 'quiz_admin_required'; end if;
    select coalesce(jsonb_agg(to_jsonb(row) - 'user_id' order by row."startedAt" desc, row.user_id), '[]') into entries
    from (
      select user_id, case when player_name = user_id::text then '관리자' else player_name end as "memberName",
        attempt_no as "attemptNumber", steps, cardinality(question_ids) as "questionCount", correct, total_ms as "totalMs",
        case when finished_at is not null then round(correct * 100.0 / cardinality(question_ids))::integer end as score,
        started_at as "startedAt", finished_at as "finishedAt",
        case when finished_at is not null then 'finished'
          when abandoned_at is not null then 'abandoned'
          when received_at >= started_at + interval '10 minutes' then 'expired'
          else 'active' end as state
      from rowing_quiz.attempts where is_preview = preview_mode
      order by started_at desc, user_id, attempt_no desc limit 26 offset page * 25
    ) row;
    return context || jsonb_build_object('entries', entries);
  end if;

  if club_name is null then
    if p_action in ('status', 'entry') then return context; end if;
    raise exception 'quiz_member_required';
  end if;

  if p_action in ('entry', 'status') then
    context := context || jsonb_build_object('canViewResult', exists (
      select 1 from rowing_quiz.attempts
      where user_id = actor and is_preview = preview_mode and player_name = club_name and finished_at is not null
    ));
  end if;

  if p_action = 'result' then
    select * into attempt from rowing_quiz.attempts
      where user_id = actor and is_preview = preview_mode and finished_at is not null
      order by attempt_no desc limit 1;
  elsif p_action = 'entry' then
    select * into attempt from rowing_quiz.attempts
      where user_id = actor and is_preview = preview_mode
      order by attempt_no desc limit 1;
  else
    select * into attempt from rowing_quiz.attempts
      where user_id = actor and is_preview = preview_mode
      order by attempt_no desc limit 1 for update;
  end if;
  if attempt.user_id is not null and attempt.player_name <> club_name then
    raise exception 'quiz_member_changed';
  end if;
  if p_action = 'entry' then
    return context || jsonb_build_object('state', 'ready', 'attemptToken', attempt.attempt_token);
  end if;
  if p_action in ('start', 'go') and attempt.user_id is null then
    next_attempt := 1;
  elsif p_action in ('retry', 'go') and attempt.user_id is not null
    and p_nickname is not distinct from attempt.attempt_token::text
    and (p_action = 'go' or attempt.finished_at is not null
      or received_at >= attempt.started_at + interval '10 minutes') then
    next_attempt := attempt.attempt_no + 1;
  end if;

  if next_attempt is not null then
    if not can_enter then raise exception 'quiz_closed'; end if;
    select count(*), count(*) filter (where category = 'club')
      into question_count, club_question_count from rowing_quiz.questions;
    if (question_count, club_question_count) not in ((15, 5), (25, 10), (30, 10)) then
      raise exception 'quiz_unavailable';
    end if;
    -- A fresh Go abandons the previous active attempt without erasing its audit history.
    if p_action = 'go' and attempt.user_id is not null and attempt.finished_at is null
      and attempt.abandoned_at is null and received_at < attempt.started_at + interval '10 minutes' then
      update rowing_quiz.attempts set abandoned_at = clock_timestamp()
        where user_id = actor and is_preview = preview_mode and attempt_no = attempt.attempt_no;
    end if;
    insert into rowing_quiz.attempts
      (user_id, is_preview, player_name, attempt_no, attempt_token, started_at, question_at, question_ids)
    select actor, preview_mode, club_name, next_attempt, gen_random_uuid(),
      clock_timestamp(), clock_timestamp(),
      array_agg(id order by case when question_count = 15 then id else random() end)
      from rowing_quiz.questions
    on conflict do nothing returning * into attempt;
    if attempt.user_id is null then raise exception 'quiz_already_entered'; end if;
  end if;
  if attempt.user_id is null then
    return context || jsonb_build_object('state', 'ready');
  end if;
  question_count := cardinality(attempt.question_ids);
  context := context || jsonb_build_object('questionCount', question_count, 'attemptToken', attempt.attempt_token,
    'attemptNumber', attempt.attempt_no, 'canRetry', can_enter);

  expires_at := attempt.started_at + interval '10 minutes';
  if attempt.finished_at is null then
    if clock_timestamp() >= expires_at then
      return context || jsonb_build_object('state', 'expired');
    end if;
    select * into strict question from rowing_quiz.questions where id = attempt.question_ids[attempt.steps + 1];
    option_order := array(
      select index from unnest(rowing_quiz.choice_order(attempt.salt, question.id)) as index
      where index < cardinality(question.choices)
    );
    elapsed := floor(greatest(0, extract(epoch from received_at - attempt.question_at) * 1000));

    -- Status also advances a timed-out question when resuming after a refresh.
    -- A retry for an older step always returns the current question.
    if (p_action = 'answer' and p_nickname is not distinct from attempt.attempt_token::text
        and p_step = attempt.steps + 1
        and received_at >= attempt.question_at and (p_choice is not null or elapsed >= 10000))
       or (p_action = 'status' and elapsed >= 10000) then
      if p_choice is not null and p_action = 'answer' and p_choice not between 0 and cardinality(option_order) - 1 then
        raise exception 'quiz_invalid_choice';
      end if;
      if elapsed < 10000 then selected := option_order[p_choice + 1]; end if;
      elapsed := least(elapsed, 10000);
      insert into rowing_quiz.answers (user_id, is_preview, attempt_no, step, choice, elapsed_ms)
        values (actor, preview_mode, attempt.attempt_no, attempt.steps + 1, selected, elapsed);
      update rowing_quiz.attempts set steps = steps + 1,
        correct = correct + case when selected = question.answer then 1 else 0 end,
        total_ms = total_ms + elapsed, question_at = clock_timestamp(),
        finished_at = case when steps + 1 = question_count then clock_timestamp() end
        where user_id = actor and is_preview = preview_mode and attempt_no = attempt.attempt_no returning * into attempt;
      if attempt.finished_at is null then
        select * into strict question from rowing_quiz.questions where id = attempt.question_ids[attempt.steps + 1];
        option_order := array(
          select index from unnest(rowing_quiz.choice_order(attempt.salt, question.id)) as index
          where index < cardinality(question.choices)
        );
      end if;
    end if;
  end if;

  if attempt.finished_at is not null then
    select 1 + count(*) into score_rank
    from rowing_quiz.best_attempts as mine
    join rowing_quiz.best_attempts as ranked on ranked.is_preview = mine.is_preview
      and (ranked.correct > mine.correct or (ranked.correct = mine.correct and ranked.total_ms < mine.total_ms))
    where mine.user_id = actor and mine.is_preview = preview_mode;
    if preview_mode or received_at >= release_at then
      select jsonb_agg(jsonb_build_object('prompt', q.prompt, 'selected', q.choices[a.choice + 1],
        'answer', q.choices[q.answer + 1], 'correct', coalesce(a.choice = q.answer, false),
        'explanation', q.explanation, 'difficulty', q.difficulty, 'sources', q.sources) order by a.step)
      into review from rowing_quiz.answers a join rowing_quiz.questions q on q.id = attempt.question_ids[a.step]
      where a.user_id = actor and a.is_preview = preview_mode and a.attempt_no = attempt.attempt_no;
    end if;
    return context || jsonb_build_object('state', 'finished',
      'memberName', case when club_name = actor::text then '관리자' else club_name end,
      'nickname', case when club_name = actor::text then '관리자' else club_name end,
      'score', round(attempt.correct * 100.0 / question_count)::integer, 'correct', attempt.correct,
      'totalMs', attempt.total_ms, 'rank', score_rank, 'review', review);
  end if;

  return context || jsonb_build_object('state', 'active', 'step', attempt.steps + 1,
    'remainingMs', greatest(0, floor(extract(epoch from
      (least(attempt.question_at + interval '10 seconds', expires_at) - clock_timestamp())) * 1000)),
    'question', jsonb_build_object('prompt', question.prompt, 'category', question.category,
      'image', question.image, 'choices', to_jsonb(array(
        select question.choices[index + 1] from unnest(option_order) as index
      ))));
end;
$$;

notify pgrst, 'reload schema';

commit;
