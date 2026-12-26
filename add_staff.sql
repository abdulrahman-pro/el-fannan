create or replace function public.add_staff(p_email text, p_role public.app_role default 'staff')
returns text language plpgsql security definer set search_path = public as $$
declare v_uid uuid;
begin
  if not public.is_owner() then raise exception 'المالك بس اللي يضيف موظفين'; end if;
  select id into v_uid from auth.users where lower(email) = lower(p_email);
  if v_uid is null then raise exception 'مفيش حساب بالايميل ده — يعمل حساب الاول من «حساب جديد»'; end if;
  if v_uid = auth.uid() then raise exception 'ده حسابك انت'; end if;
  if exists (select 1 from public.profiles where id = v_uid and shop_id is not null) then
    raise exception 'الحساب ده تابع لمحل تاني';
  end if;
  update public.profiles set shop_id = public.current_shop_id(), role = p_role where id = v_uid;
  return 'ok';
end $$;
revoke all on function public.add_staff(text, public.app_role) from public, anon;
grant execute on function public.add_staff(text, public.app_role) to authenticated;
