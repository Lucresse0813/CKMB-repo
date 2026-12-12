begin;

drop trigger if exists auth_users_enforce_account_limit on auth.users;
drop function if exists public.consume_account_registration_slot();
drop function if exists public.can_register_account();

create or replace function public.require_admin_invitation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.invited_at is null then
    raise exception using
      errcode = '42501',
      message = 'New accounts require an administrator invitation.';
  end if;
  return new;
end;
$$;

revoke all on function public.require_admin_invitation() from public, anon, authenticated;
drop trigger if exists auth_users_require_admin_invitation on auth.users;
create trigger auth_users_require_admin_invitation
before insert on auth.users
for each row execute function public.require_admin_invitation();

create table if not exists public.checkpoints (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 2 and 120),
  location text not null check (length(btrim(location)) between 2 and 240),
  active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists checkpoints_active_name_idx
  on public.checkpoints (lower(name))
  where active;

alter table public.profiles
  add column if not exists role text,
  add column if not exists is_active boolean,
  add column if not exists checkpoint_id uuid references public.checkpoints(id) on delete set null;

update public.profiles
set role = coalesce(role, 'admin'),
    is_active = coalesce(is_active, true)
where role is null or is_active is null;

alter table public.profiles
  alter column role set default 'pending',
  alter column role set not null,
  alter column is_active set default true,
  alter column is_active set not null;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_role_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_role_check
      check (role in ('admin', 'checkpoint', 'pending'));
  end if;
end;
$$;

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(new.email), ''),
      'Account'
    ),
    'pending'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_profile_for_auth_user() from public, anon, authenticated;
drop trigger if exists auth_users_create_profile on auth.users;
create trigger auth_users_create_profile
after insert on auth.users
for each row execute function public.create_profile_for_auth_user();

insert into public.profiles (id, full_name, role)
select
  u.id,
  coalesce(
    nullif(btrim(p.full_name), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(u.email), ''),
    'Account'
  ),
  'admin'
from auth.users u
left join public.profiles p on p.id = u.id
where p.id is null
on conflict (id) do nothing;

create or replace function public.get_auth_session_status()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  session_id uuid;
  login_at timestamptz;
  expires_at timestamptz;
  server_now timestamptz := clock_timestamp();
  account_role text;
  account_active boolean;
begin
  if auth.uid() is null or nullif(auth.jwt() ->> 'session_id', '') is null then
    return jsonb_build_object(
      'valid', false,
      'active', false,
      'role', null,
      'expires_at', null,
      'server_now', server_now
    );
  end if;

  begin
    session_id := (auth.jwt() ->> 'session_id')::uuid;
  exception when invalid_text_representation then
    return jsonb_build_object(
      'valid', false,
      'active', false,
      'role', null,
      'expires_at', null,
      'server_now', server_now
    );
  end;

  select s.created_at, p.role, p.is_active
  into login_at, account_role, account_active
  from auth.sessions s
  join public.profiles p on p.id = s.user_id
  where s.id = session_id
    and s.user_id = auth.uid();

  if not found then
    return jsonb_build_object(
      'valid', false,
      'active', false,
      'role', null,
      'expires_at', null,
      'server_now', server_now
    );
  end if;

  expires_at := login_at + interval '24 hours';
  return jsonb_build_object(
    'valid', account_active and server_now < expires_at,
    'active', account_active,
    'role', account_role,
    'expires_at', expires_at,
    'server_now', server_now
  );
end;
$$;

revoke all on function public.get_auth_session_status() from public, anon;
grant execute on function public.get_auth_session_status() to authenticated;

create or replace function public.current_user_role()
returns text
language sql
security definer
set search_path = pg_catalog, public
as $$
  select case
    when status.data ->> 'valid' = 'true' then status.data ->> 'role'
    else null
  end
  from public.get_auth_session_status() as status(data);
$$;

revoke all on function public.current_user_role() from public, anon;
grant execute on function public.current_user_role() to authenticated;

create or replace function public.protect_last_admin()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if old.role = 'admin'
    and old.is_active
    and (new.role is distinct from old.role or not new.is_active)
    and (
      select count(*)
      from public.profiles
      where role = 'admin' and is_active
    ) <= 1 then
    raise exception using
      errcode = '23514',
      message = 'The last active administrator cannot be demoted or deactivated.';
  end if;
  return new;
end;
$$;

revoke all on function public.protect_last_admin() from public, anon, authenticated;
drop trigger if exists profiles_protect_last_admin on public.profiles;
create trigger profiles_protect_last_admin
before update of role, is_active on public.profiles
for each row execute function public.protect_last_admin();

create or replace function public.revoke_sessions_for_inactive_profile()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if old.is_active and not new.is_active then
    delete from auth.sessions where user_id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function public.revoke_sessions_for_inactive_profile() from public, anon, authenticated;
drop trigger if exists profiles_revoke_sessions_when_inactive on public.profiles;
create trigger profiles_revoke_sessions_when_inactive
after update of is_active on public.profiles
for each row execute function public.revoke_sessions_for_inactive_profile();

create table if not exists public.qr_scan_logs (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  client_name text,
  qr_code_id uuid references public.qr_tokens(id) on delete set null,
  checkpoint_id uuid not null references public.checkpoints(id) on delete restrict,
  checkpoint_name text not null,
  checkpoint_location text not null,
  scanned_by uuid not null references auth.users(id) on delete restrict,
  scanned_by_name text not null,
  request_id uuid not null,
  token_fingerprint text not null,
  scan_status text not null check (scan_status in ('successful', 'invalid', 'already_recorded')),
  scanned_at timestamptz not null default now(),
  unique (scanned_by, request_id)
);

alter table public.qr_scan_logs
  add column if not exists client_name text,
  add column if not exists checkpoint_name text,
  add column if not exists checkpoint_location text,
  add column if not exists scanned_by_name text;

update public.qr_scan_logs s
set checkpoint_name = coalesce(
      s.checkpoint_name,
      (select cp.name from public.checkpoints cp where cp.id = s.checkpoint_id)
    ),
    checkpoint_location = coalesce(
      s.checkpoint_location,
      (select cp.location from public.checkpoints cp where cp.id = s.checkpoint_id)
    ),
    scanned_by_name = coalesce(
      s.scanned_by_name,
      (select p.full_name from public.profiles p where p.id = s.scanned_by),
      (select u.email from auth.users u where u.id = s.scanned_by),
      'Account'
    ),
    client_name = coalesce(
      s.client_name,
      (select c.full_name from public.clients c where c.id = s.client_id)
    )
where s.checkpoint_name is null
  or s.checkpoint_location is null
  or s.scanned_by_name is null
  or (s.client_id is not null and s.client_name is null);

alter table public.qr_scan_logs
  alter column checkpoint_name set not null,
  alter column checkpoint_location set not null,
  alter column scanned_by_name set not null;

create index if not exists qr_scan_logs_scanned_at_idx
  on public.qr_scan_logs (scanned_at desc);
create index if not exists qr_scan_logs_checkpoint_scanned_at_idx
  on public.qr_scan_logs (checkpoint_id, scanned_at desc);
create index if not exists qr_scan_logs_scanned_by_scanned_at_idx
  on public.qr_scan_logs (scanned_by, scanned_at desc);
create index if not exists qr_scan_logs_client_scanned_at_idx
  on public.qr_scan_logs (client_id, scanned_at desc);
create index if not exists qr_scan_logs_qr_code_scanned_at_idx
  on public.qr_scan_logs (qr_code_id, scanned_at desc);

create table if not exists public.qr_scan_notifications (
  id uuid primary key default gen_random_uuid(),
  scan_log_id uuid not null references public.qr_scan_logs(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (scan_log_id, recipient_id)
);

create index if not exists qr_scan_notifications_recipient_unread_idx
  on public.qr_scan_notifications (recipient_id, created_at desc)
  where read_at is null;

create or replace function public.notify_admins_of_qr_scan()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.scan_status = 'successful' then
    insert into public.qr_scan_notifications (scan_log_id, recipient_id)
    select new.id, p.id
    from public.profiles p
    where p.role = 'admin'
    on conflict (scan_log_id, recipient_id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function public.notify_admins_of_qr_scan() from public, anon, authenticated;
drop trigger if exists qr_scan_logs_notify_admins on public.qr_scan_logs;
create trigger qr_scan_logs_notify_admins
after insert on public.qr_scan_logs
for each row execute function public.notify_admins_of_qr_scan();

create or replace function public.record_checkpoint_qr_scan(
  p_qr_value text,
  p_request_id uuid,
  p_checkpoint_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor_id uuid := auth.uid();
  v_actor_role text;
  v_actor_name text;
  v_assigned_checkpoint uuid;
  v_checkpoint_id uuid;
  v_checkpoint_name text;
  v_checkpoint_location text;
  v_client_id uuid;
  v_client_name text;
  v_qr_code_id uuid;
  v_qr_active boolean;
  v_qr_expires_at timestamptz;
  v_scan_status text := 'invalid';
  v_scan_id uuid;
  v_scanned_at timestamptz;
  v_existing public.qr_scan_logs%rowtype;
  v_token text := coalesce(p_qr_value, '');
begin
  if v_actor_id is null then
    raise exception using errcode = '42501', message = 'Authentication is required.';
  end if;
  if p_request_id is null then
    raise exception using errcode = '22023', message = 'A request identifier is required.';
  end if;
  if length(v_token) > 4096 then
    raise exception using errcode = '22023', message = 'The scanned QR value is too long.';
  end if;

  select p.role, p.full_name, p.checkpoint_id
  into v_actor_role, v_actor_name, v_assigned_checkpoint
  from public.profiles p
  where p.id = v_actor_id;

  if v_actor_role is null or v_actor_role not in ('admin', 'checkpoint') then
    raise exception using errcode = '42501', message = 'You are not authorized to scan QR codes.';
  end if;

  if v_actor_role = 'checkpoint' then
    v_checkpoint_id := v_assigned_checkpoint;
    if v_checkpoint_id is null then
      raise exception using errcode = '42501', message = 'No checkpoint is assigned to this account.';
    end if;
    if p_checkpoint_id is not null and p_checkpoint_id <> v_checkpoint_id then
      raise exception using errcode = '42501', message = 'You cannot scan for another checkpoint.';
    end if;
  else
    v_checkpoint_id := p_checkpoint_id;
  end if;

  select cp.name, cp.location
  into v_checkpoint_name, v_checkpoint_location
  from public.checkpoints cp
  where cp.id = v_checkpoint_id
    and cp.active;

  if v_checkpoint_name is null then
    raise exception using errcode = '22023', message = 'Select an active checkpoint.';
  end if;

  perform pg_advisory_xact_lock(hashtext(v_actor_id::text), hashtext(p_request_id::text));

  select * into v_existing
  from public.qr_scan_logs s
  where s.scanned_by = v_actor_id
    and s.request_id = p_request_id;

  if found then
    return jsonb_build_object(
      'id', v_existing.id,
      'status', v_existing.scan_status,
      'client_id', v_existing.client_id,
      'client_name', v_existing.client_name,
      'qr_code_id', v_existing.qr_code_id,
      'checkpoint_id', v_existing.checkpoint_id,
      'checkpoint_name', v_existing.checkpoint_name,
      'checkpoint_location', v_existing.checkpoint_location,
      'scanned_by', v_actor_id,
      'scanned_by_name', v_existing.scanned_by_name,
      'scanned_at', v_existing.scanned_at
    );
  end if;

  if length(v_token) > 0 then
    select q.id, c.id, c.full_name
      , q.active, q.expires_at
    into v_qr_code_id, v_client_id, v_client_name, v_qr_active, v_qr_expires_at
    from public.qr_tokens q
    join public.clients c on c.id = q.client_id
    where q.token = v_token
    limit 1;
  end if;

  if v_qr_code_id is not null then
    perform pg_advisory_xact_lock(hashtext(v_qr_code_id::text), hashtext(v_checkpoint_id::text));
    if not coalesce(v_qr_active, false)
      or (v_qr_expires_at is not null and v_qr_expires_at <= now()) then
      v_scan_status := 'invalid';
    elsif exists (
      select 1
      from public.qr_scan_logs s
      where s.qr_code_id = v_qr_code_id
        and s.checkpoint_id = v_checkpoint_id
        and s.scan_status = 'successful'
        and s.scanned_at > now() - interval '5 seconds'
    ) then
      v_scan_status := 'already_recorded';
    else
      v_scan_status := 'successful';
    end if;
  end if;

  insert into public.qr_scan_logs (
    client_id, client_name, qr_code_id, checkpoint_id, checkpoint_name,
    checkpoint_location, scanned_by, scanned_by_name, request_id,
    token_fingerprint, scan_status
  )
  values (
    v_client_id, v_client_name, v_qr_code_id, v_checkpoint_id, v_checkpoint_name,
    v_checkpoint_location, v_actor_id, v_actor_name, p_request_id,
    md5(v_token), v_scan_status
  )
  returning id, scanned_at into v_scan_id, v_scanned_at;

  return jsonb_build_object(
    'id', v_scan_id,
    'status', v_scan_status,
    'client_id', v_client_id,
    'client_name', v_client_name,
    'qr_code_id', v_qr_code_id,
    'checkpoint_id', v_checkpoint_id,
    'checkpoint_name', v_checkpoint_name,
    'checkpoint_location', v_checkpoint_location,
    'scanned_by', v_actor_id,
    'scanned_by_name', v_actor_name,
    'scanned_at', v_scanned_at
  );
end;
$$;

revoke all on function public.record_checkpoint_qr_scan(text, uuid, uuid) from public, anon;
grant execute on function public.record_checkpoint_qr_scan(text, uuid, uuid) to authenticated;

create or replace function public.get_admin_qr_scan_logs(
  p_search text default null,
  p_checkpoint_id uuid default null,
  p_scanned_by uuid default null,
  p_status text default null,
  p_from date default null,
  p_to date default null,
  p_scan_id uuid default null,
  p_page integer default 1,
  p_page_size integer default 25
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_page integer := least(greatest(coalesce(p_page, 1), 1), 1000000);
  v_page_size integer := least(greatest(coalesce(p_page_size, 25), 1), 100);
  v_result jsonb;
begin
  if auth.uid() is null or public.current_user_role() is distinct from 'admin' then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;
  if p_status is not null and p_status not in ('successful', 'invalid', 'already_recorded') then
    raise exception using errcode = '22023', message = 'Invalid scan status filter.';
  end if;
  with filtered as (
    select
      s.id,
      s.client_id,
      s.client_name,
      s.qr_code_id,
      s.checkpoint_name,
      s.checkpoint_location,
      s.scanned_by,
      s.scanned_by_name,
      s.scanned_at,
      s.scan_status
    from public.qr_scan_logs s
    where (nullif(btrim(p_search), '') is null
      or s.client_name ilike '%' || btrim(p_search) || '%'
      or s.qr_code_id::text ilike '%' || btrim(p_search) || '%')
      and (p_checkpoint_id is null or s.checkpoint_id = p_checkpoint_id)
      and (p_scanned_by is null or s.scanned_by = p_scanned_by)
      and (p_status is null or s.scan_status = p_status)
      and (p_scan_id is null or s.id = p_scan_id)
      and (p_from is null or s.scanned_at >= (p_from::timestamp at time zone 'Asia/Manila'))
      and (p_to is null or s.scanned_at < ((p_to + 1)::timestamp at time zone 'Asia/Manila'))
  ),
  page_rows as (
    select *
    from filtered
    order by scanned_at desc
    offset ((v_page - 1) * v_page_size)
    limit v_page_size
  )
  select jsonb_build_object(
    'total', (select count(*) from filtered),
    'page', v_page,
    'page_size', v_page_size,
    'rows', coalesce((
      select jsonb_agg(to_jsonb(page_rows) order by page_rows.scanned_at desc)
      from page_rows
    ), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_admin_qr_scan_logs(text, uuid, uuid, text, date, date, uuid, integer, integer) from public, anon;
grant execute on function public.get_admin_qr_scan_logs(text, uuid, uuid, text, date, date, uuid, integer, integer) to authenticated;

create or replace function public.get_admin_scan_filter_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null or public.current_user_role() is distinct from 'admin' then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;

  select jsonb_build_object(
    'checkpoints', coalesce((
      select jsonb_agg(jsonb_build_object('id', cp.id, 'name', cp.name, 'active', cp.active) order by cp.name)
      from public.checkpoints cp
    ), '[]'::jsonb),
    'personnel', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name) order by p.full_name)
      from public.profiles p
      where p.role in ('admin', 'checkpoint')
    ), '[]'::jsonb)
  )
  into v_result;

  return v_result;
end;
$$;

revoke all on function public.get_admin_scan_filter_options() from public, anon;
grant execute on function public.get_admin_scan_filter_options() to authenticated;

create or replace function public.get_admin_qr_scan_notifications(p_limit integer default 20)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null or public.current_user_role() is distinct from 'admin' then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;

  select coalesce(jsonb_agg(to_jsonb(items) order by items.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      n.id as notification_id,
      n.scan_log_id,
      n.created_at,
      n.read_at,
      s.client_id,
      s.client_name,
      s.qr_code_id,
      s.checkpoint_name,
      s.checkpoint_location,
      s.scanned_by_name,
      s.scanned_at
    from public.qr_scan_notifications n
    join public.qr_scan_logs s on s.id = n.scan_log_id
    where n.recipient_id = auth.uid()
    order by n.created_at desc
    limit least(greatest(coalesce(p_limit, 20), 1), 50)
  ) items;

  return v_result;
end;
$$;

revoke all on function public.get_admin_qr_scan_notifications(integer) from public, anon;
grant execute on function public.get_admin_qr_scan_notifications(integer) to authenticated;

create or replace function public.get_admin_qr_scan_unread_count()
returns bigint
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_count bigint;
begin
  if auth.uid() is null or public.current_user_role() is distinct from 'admin' then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;

  select count(*)
  into v_count
  from public.qr_scan_notifications n
  where n.recipient_id = auth.uid()
    and n.read_at is null;

  return v_count;
end;
$$;

revoke all on function public.get_admin_qr_scan_unread_count() from public, anon;
grant execute on function public.get_admin_qr_scan_unread_count() to authenticated;

create or replace function public.mark_admin_qr_scan_notification_read(p_notification_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or public.current_user_role() is distinct from 'admin' then
    raise exception using errcode = '42501', message = 'Administrator access is required.';
  end if;

  update public.qr_scan_notifications
  set read_at = coalesce(read_at, now())
  where id = p_notification_id
    and recipient_id = auth.uid();

  return found;
end;
$$;

revoke all on function public.mark_admin_qr_scan_notification_read(uuid) from public, anon;
grant execute on function public.mark_admin_qr_scan_notification_read(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.qr_tokens enable row level security;
alter table public.client_documents enable row level security;
alter table public.client_activity_log enable row level security;
alter table public.checkpoints enable row level security;
alter table public.qr_scan_logs enable row level security;
alter table public.qr_scan_notifications enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
drop policy if exists "Users can insert own profile" on public.profiles;
drop policy if exists "Users can update own profile" on public.profiles;
drop policy if exists "Admins can view profiles" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select to authenticated
  using (id = auth.uid() and public.current_user_role() is not null);
create policy "Admins can view profiles"
  on public.profiles for select to authenticated using (public.current_user_role() = 'admin');
drop policy if exists "Users can update own profile name" on public.profiles;
create policy "Users can update own profile name"
  on public.profiles for update to authenticated
  using (id = auth.uid() and public.current_user_role() is not null)
  with check (id = auth.uid() and public.current_user_role() is not null);

drop policy if exists "Users can view own clients" on public.clients;
drop policy if exists "Users can insert own clients" on public.clients;
drop policy if exists "Users can update own clients" on public.clients;
drop policy if exists "Users can delete own clients" on public.clients;
drop policy if exists "Authenticated admins can view shared clients" on public.clients;
drop policy if exists "Authenticated admins can insert shared clients" on public.clients;
drop policy if exists "Authenticated admins can update shared clients" on public.clients;
drop policy if exists "Authenticated admins can delete shared clients" on public.clients;
drop policy if exists "Admins can view shared clients" on public.clients;
drop policy if exists "Admins can insert shared clients" on public.clients;
drop policy if exists "Admins can update shared clients" on public.clients;
drop policy if exists "Admins can delete shared clients" on public.clients;
create policy "Admins can view shared clients"
  on public.clients for select to authenticated using (public.current_user_role() = 'admin');
create policy "Admins can insert shared clients"
  on public.clients for insert to authenticated with check (public.current_user_role() = 'admin');
create policy "Admins can update shared clients"
  on public.clients for update to authenticated
  using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');
create policy "Admins can delete shared clients"
  on public.clients for delete to authenticated using (public.current_user_role() = 'admin');

drop policy if exists "Users can view own qr tokens" on public.qr_tokens;
drop policy if exists "Users can insert own qr tokens" on public.qr_tokens;
drop policy if exists "Users can update own qr tokens" on public.qr_tokens;
drop policy if exists "Users can delete own qr tokens" on public.qr_tokens;
drop policy if exists "Authenticated admins can view shared QR tokens" on public.qr_tokens;
drop policy if exists "Authenticated admins can insert shared QR tokens" on public.qr_tokens;
drop policy if exists "Authenticated admins can update shared QR tokens" on public.qr_tokens;
drop policy if exists "Authenticated admins can delete shared QR tokens" on public.qr_tokens;
drop policy if exists "Admins can view shared QR tokens" on public.qr_tokens;
drop policy if exists "Admins can insert shared QR tokens" on public.qr_tokens;
drop policy if exists "Admins can update shared QR tokens" on public.qr_tokens;
drop policy if exists "Admins can delete shared QR tokens" on public.qr_tokens;
create policy "Admins can view shared QR tokens"
  on public.qr_tokens for select to authenticated using (public.current_user_role() = 'admin');
create policy "Admins can insert shared QR tokens"
  on public.qr_tokens for insert to authenticated with check (public.current_user_role() = 'admin');
create policy "Admins can update shared QR tokens"
  on public.qr_tokens for update to authenticated
  using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');
create policy "Admins can delete shared QR tokens"
  on public.qr_tokens for delete to authenticated using (public.current_user_role() = 'admin');

drop policy if exists "Users can view own documents" on public.client_documents;
drop policy if exists "Users can insert own documents" on public.client_documents;
drop policy if exists "Users can delete own documents" on public.client_documents;
drop policy if exists "Authenticated admins can view shared documents" on public.client_documents;
drop policy if exists "Authenticated admins can insert shared documents" on public.client_documents;
drop policy if exists "Authenticated admins can delete shared documents" on public.client_documents;
drop policy if exists "Admins can view shared documents" on public.client_documents;
drop policy if exists "Admins can insert shared documents" on public.client_documents;
drop policy if exists "Admins can delete shared documents" on public.client_documents;
create policy "Admins can view shared documents"
  on public.client_documents for select to authenticated using (public.current_user_role() = 'admin');
create policy "Admins can insert shared documents"
  on public.client_documents for insert to authenticated with check (public.current_user_role() = 'admin');
create policy "Admins can delete shared documents"
  on public.client_documents for delete to authenticated using (public.current_user_role() = 'admin');

drop policy if exists "Users can view own activity" on public.client_activity_log;
drop policy if exists "Authenticated admins can view client activity" on public.client_activity_log;
drop policy if exists "Admins can view client activity" on public.client_activity_log;
create policy "Admins can view client activity"
  on public.client_activity_log for select to authenticated using (public.current_user_role() = 'admin');

drop policy if exists "Admins manage checkpoints" on public.checkpoints;
drop policy if exists "Admins can view checkpoints" on public.checkpoints;
drop policy if exists "Assigned personnel can view checkpoint" on public.checkpoints;
drop policy if exists "Admins can create checkpoints" on public.checkpoints;
drop policy if exists "Admins can update checkpoints" on public.checkpoints;
create policy "Admins can view checkpoints"
  on public.checkpoints for select to authenticated using (public.current_user_role() = 'admin');
create policy "Assigned personnel can view checkpoint"
  on public.checkpoints for select to authenticated
  using (
    public.current_user_role() = 'checkpoint'
    and id = (select p.checkpoint_id from public.profiles p where p.id = auth.uid())
  );
create policy "Admins can create checkpoints"
  on public.checkpoints for insert to authenticated
  with check (public.current_user_role() = 'admin' and created_by = auth.uid());
create policy "Admins can update checkpoints"
  on public.checkpoints for update to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

drop policy if exists "Admins can view QR scan logs" on public.qr_scan_logs;
create policy "Admins can view QR scan logs"
  on public.qr_scan_logs for select to authenticated using (public.current_user_role() = 'admin');

drop policy if exists "Recipients can view QR scan notifications" on public.qr_scan_notifications;
drop policy if exists "Recipients can update QR scan notification state" on public.qr_scan_notifications;
create policy "Recipients can view QR scan notifications"
  on public.qr_scan_notifications for select to authenticated
  using (recipient_id = auth.uid() and public.current_user_role() = 'admin');
create policy "Recipients can update QR scan notification state"
  on public.qr_scan_notifications for update to authenticated
  using (recipient_id = auth.uid() and public.current_user_role() = 'admin')
  with check (recipient_id = auth.uid() and public.current_user_role() = 'admin');

revoke all on public.profiles from public, anon, authenticated;
grant select, update (full_name) on public.profiles to authenticated;
revoke all on public.checkpoints from public, anon, authenticated;
grant select, insert, update on public.checkpoints to authenticated;
revoke all on public.qr_scan_logs from public, anon, authenticated;
grant select on public.qr_scan_logs to authenticated;
revoke all on public.qr_scan_notifications from public, anon, authenticated;
grant select, update (read_at) on public.qr_scan_notifications to authenticated;
grant all on public.profiles, public.checkpoints, public.qr_scan_logs, public.qr_scan_notifications to service_role;

drop policy if exists "Authenticated admins can read shared client files" on storage.objects;
drop policy if exists "Authenticated admins can upload shared client files" on storage.objects;
drop policy if exists "Authenticated admins can update shared client files" on storage.objects;
drop policy if exists "Authenticated admins can delete shared client files" on storage.objects;
drop policy if exists "Users manage own client files" on storage.objects;
drop policy if exists "Admins can read shared client files" on storage.objects;
drop policy if exists "Admins can upload shared client files" on storage.objects;
drop policy if exists "Admins can update shared client files" on storage.objects;
drop policy if exists "Admins can delete shared client files" on storage.objects;
create policy "Admins can read shared client files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'client-files'
    and public.current_user_role() = 'admin'
    and exists (
      select 1
      from public.clients c
      where c.profile_url = storage.objects.name
         or exists (
           select 1
           from public.client_documents d
           where d.client_id = c.id and d.file_path = storage.objects.name
         )
    )
  );
create policy "Admins can upload shared client files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'client-files'
    and public.current_user_role() = 'admin'
    and (storage.foldername(name))[1] = 'clients'
    and exists (
      select 1 from public.clients c
      where c.id::text = (storage.foldername(name))[2]
    )
  );
create policy "Admins can update shared client files"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'client-files'
    and public.current_user_role() = 'admin'
    and (storage.foldername(name))[1] = 'clients'
    and exists (
      select 1 from public.clients c
      where c.id::text = (storage.foldername(name))[2]
    )
  )
  with check (
    bucket_id = 'client-files'
    and public.current_user_role() = 'admin'
    and (storage.foldername(name))[1] = 'clients'
    and exists (
      select 1 from public.clients c
      where c.id::text = (storage.foldername(name))[2]
    )
  );
create policy "Admins can delete shared client files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'client-files'
    and public.current_user_role() = 'admin'
    and exists (
      select 1
      from public.clients c
      where c.profile_url = storage.objects.name
         or exists (
           select 1
           from public.client_documents d
           where d.client_id = c.id and d.file_path = storage.objects.name
         )
    )
  );

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'qr_scan_notifications'
    ) then
    alter publication supabase_realtime add table public.qr_scan_notifications;
  end if;
end;
$$;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = 'profiles'
    ) then
    alter publication supabase_realtime add table public.profiles;
  end if;
end;
$$;

commit;
