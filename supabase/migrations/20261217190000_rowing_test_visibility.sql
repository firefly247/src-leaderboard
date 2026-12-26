begin;

create table rowing_quiz.test_visibility (
  id boolean primary key default true check (id),
  admin_only boolean not null default false
);

insert into rowing_quiz.test_visibility default values;
alter table rowing_quiz.test_visibility enable row level security;
revoke all on rowing_quiz.test_visibility from public, anon, authenticated;

create function public.rowing_test_visibility(p_admin_only boolean default null)
returns jsonb language plpgsql volatile security definer set search_path = pg_catalog as $$
declare
  is_member boolean;
  is_admin boolean;
  admin_only boolean;
begin
  select player_name is not null, role = 'admin' into is_member, is_admin
    from public.club_accounts where user_id = auth.uid();

  if p_admin_only is not null then
    if is_admin is distinct from true then raise exception 'quiz_admin_required'; end if;
    update rowing_quiz.test_visibility set admin_only = p_admin_only where id;
  end if;

  select v.admin_only into admin_only from rowing_quiz.test_visibility v where v.id;
  admin_only := coalesce(admin_only, true);
  return jsonb_build_object('adminOnly', admin_only, 'admin', is_admin is true,
    'canOpen', is_admin is true or (not admin_only and is_member is true));
end;
$$;

revoke all on function public.rowing_test_visibility(boolean) from public, anon, authenticated;
grant execute on function public.rowing_test_visibility(boolean) to authenticated;

notify pgrst, 'reload schema';

commit;
