begin;

create function public.rowing_test_guest_open()
returns boolean language sql stable security definer set search_path = pg_catalog as $$
  select coalesce((select not admin_only from rowing_quiz.test_visibility where id), false);
$$;

revoke all on function public.rowing_test_guest_open() from public, anon, authenticated;
grant execute on function public.rowing_test_guest_open() to anon, authenticated;

notify pgrst, 'reload schema';

commit;
