begin;

create table if not exists public.admin_account_creation_permits (
  permit_token text primary key,
  email text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  constraint admin_account_creation_permits_email_normalized
    check (email = lower(btrim(email)))
);

create index if not exists admin_account_creation_permits_email_expires_idx
  on public.admin_account_creation_permits (email, expires_at);

alter table public.admin_account_creation_permits enable row level security;
revoke all on table public.admin_account_creation_permits from public, anon, authenticated;
grant select, insert, delete on table public.admin_account_creation_permits to service_role;

create or replace function public.require_admin_invitation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_permit_used boolean;
begin
  if new.invited_at is not null then
    return new;
  end if;

  delete from public.admin_account_creation_permits p
  where p.email = lower(new.email)
    and p.permit_token = (new.raw_user_meta_data ->> 'admin_account_creation_permit')
    and p.expires_at > now()
  returning true into v_permit_used;

  if not coalesce(v_permit_used, false) then
    raise exception using
      errcode = '42501',
      message = 'New accounts require an administrator invitation or a valid single-use administrator permit.';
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
