begin;

create function public.rowing_quiz_visibility(p_admin_only boolean default null)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  club_name text;
  is_admin boolean;
  admin_only boolean;
  changed_at timestamptz := statement_timestamp();
begin
  select player_name, role = 'admin' into club_name, is_admin
    from public.club_accounts where user_id = auth.uid();

  if p_admin_only is not null then
    if is_admin is distinct from true then raise exception 'quiz_admin_required'; end if;

    -- Preserve a scheduled future close. Without one, access stays open until changed.
    update rowing_quiz.event e set
      admin_only = p_admin_only,
      opens_at = case when p_admin_only then e.opens_at else least(e.opens_at, changed_at) end,
      closes_at = case when p_admin_only or e.closes_at > changed_at then e.closes_at else 'infinity'::timestamptz end
    where id and e.admin_only is distinct from p_admin_only;
  end if;

  select e.admin_only into admin_only from rowing_quiz.event e where id;
  admin_only := coalesce(admin_only, true);
  return jsonb_build_object('adminOnly', admin_only, 'admin', coalesce(is_admin, false),
    'canOpen', is_admin is true or (not admin_only and club_name is not null));
end;
$$;

revoke all on function public.rowing_quiz_visibility(boolean) from public, anon, authenticated;
grant execute on function public.rowing_quiz_visibility(boolean) to authenticated;

notify pgrst, 'reload schema';

commit;
