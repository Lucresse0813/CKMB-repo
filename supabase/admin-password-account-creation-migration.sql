begin;

create or replace function public.require_admin_invitation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.invited_at is null
    and coalesce(new.raw_app_meta_data ->> 'admin_account_creation', '') <> 'true' then
    raise exception using
      errcode = '42501',
      message = 'New accounts require an administrator invitation or server-authorized account creation.';
  end if;
  return new;
end;
$$;

revoke all on function public.require_admin_invitation() from public, anon, authenticated;

drop trigger if exists auth_users_require_admin_invitation on auth.users;
create trigger auth_users_require_admin_invitation
before insert on auth.users
for each row execute function public.require_admin_invitation();

commit;
