begin;

alter table public.qr_tokens
  add column if not exists expires_at timestamptz;

create or replace function public.validate_qr_expiration()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if old.expires_at is not null
      and old.expires_at <= now()
      and new.token = old.token
      and new.expires_at is distinct from old.expires_at then
      raise exception 'An expired QR code must be regenerated before its expiry can be changed';
    end if;
  end if;

  if new.expires_at is not null and new.expires_at <= now() then
    raise exception 'QR expiration must be in the future';
  end if;
  return new;
end;
$$;

drop trigger if exists qr_tokens_validate_expiration on public.qr_tokens;
create trigger qr_tokens_validate_expiration
before insert or update of expires_at on public.qr_tokens
for each row execute function public.validate_qr_expiration();

alter table public.clients
  add column if not exists forest_product_type text,
  add column if not exists total_board_feet numeric(14, 2),
  add column if not exists registered_by uuid references auth.users(id),
  add column if not exists approved_by_name text;

create index if not exists clients_owner_created_at_idx
  on public.clients(owner_id, created_at desc);

update public.clients c
set registered_by = coalesce(c.registered_by, c.owner_id),
    approved_by_name = coalesce(
      nullif(btrim(c.approved_by_name), ''),
      nullif(btrim(p.full_name), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(u.email), ''),
      nullif(btrim(u.phone), ''),
      'Account'
    )
from auth.users u
left join public.profiles p on p.id = u.id
where c.owner_id = u.id
  and (c.registered_by is null or nullif(btrim(c.approved_by_name), '') is null);

alter table public.clients
  alter column registered_by set not null,
  alter column approved_by_name set not null;

create or replace function public.set_client_registration_details()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account_name text;
begin
  if tg_op = 'UPDATE' then
    new.registered_by := old.registered_by;
    new.approved_by_name := old.approved_by_name;

    if new.forest_product_type is distinct from old.forest_product_type
      or new.total_board_feet is distinct from old.total_board_feet then
      if new.forest_product_type is null or btrim(new.forest_product_type) = '' then
        raise exception 'Type of forest product is required';
      end if;
      if new.total_board_feet is null or new.total_board_feet < 0 then
        raise exception 'Total board feet must be zero or greater';
      end if;
    end if;
  else
    if auth.uid() is null then
      raise exception 'An authenticated user is required to register a client';
    end if;

    select coalesce(
      nullif(btrim(p.full_name), ''),
      nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(btrim(u.email), ''),
      nullif(btrim(u.phone), ''),
      'Account'
    )
    into v_account_name
    from auth.users u
    left join public.profiles p on p.id = u.id
    where u.id = auth.uid();

    if v_account_name is null then
      raise exception 'Could not identify the registering account';
    end if;

    new.registered_by := auth.uid();
    new.approved_by_name := v_account_name;

    if new.forest_product_type is null or btrim(new.forest_product_type) = '' then
      raise exception 'Type of forest product is required';
    end if;
    if new.total_board_feet is null or new.total_board_feet < 0 then
      raise exception 'Total board feet must be zero or greater';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists clients_set_registration_details on public.clients;
create trigger clients_set_registration_details
before insert or update on public.clients
for each row execute function public.set_client_registration_details();

create table if not exists public.account_registration_state (
  singleton boolean primary key default true check (singleton),
  registered_count integer not null check (registered_count >= 0)
);

alter table public.account_registration_state enable row level security;
revoke all on table public.account_registration_state from public, anon, authenticated;

-- Keep this count after user deletion so removed accounts cannot reopen signup slots.
create or replace function public.consume_account_registration_slot()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_registered_count integer;
begin
  perform pg_advisory_xact_lock(751934, 3);

  insert into public.account_registration_state (singleton, registered_count)
  select true, count(*)::integer
  from auth.users
  on conflict (singleton) do nothing;

  update public.account_registration_state
  set registered_count = registered_count + 1
  where singleton = true
    and registered_count < 3
  returning registered_count into v_registered_count;

  if v_registered_count is null then
    raise exception using
      errcode = 'P0001',
      message = 'The maximum of three registered accounts has been reached.';
  end if;

  return new;
end;
$$;

revoke all on function public.consume_account_registration_slot() from public, anon, authenticated;
drop trigger if exists auth_users_enforce_account_limit on auth.users;
create trigger auth_users_enforce_account_limit
before insert on auth.users
for each row execute function public.consume_account_registration_slot();

insert into public.account_registration_state (singleton, registered_count)
select true, count(*)::integer
from auth.users
on conflict (singleton) do nothing;

create or replace function public.can_register_account()
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select coalesce(
    (select registered_count < 3
     from public.account_registration_state
     where singleton = true),
    (select count(*) < 3 from auth.users)
  );
$$;

revoke all on function public.can_register_account() from public;
grant execute on function public.can_register_account() to anon, authenticated;

create or replace function public.get_dashboard_data(
  p_period text default 'daily',
  p_date date default null
)
returns jsonb
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_today date := (now() at time zone 'Asia/Manila')::date;
  v_selected_date date := coalesce(p_date, (now() at time zone 'Asia/Manila')::date);
  v_today_start timestamptz;
  v_tomorrow_start timestamptz;
  v_month_start timestamptz;
  v_next_month_start timestamptz;
  v_year_start timestamptz;
  v_next_year_start timestamptz;
  v_selected_start timestamptz;
  v_selected_end timestamptz;
  v_total bigint;
  v_male bigint;
  v_female bigint;
  v_today_count bigint;
  v_month_count bigint;
  v_year_count bigint;
  v_selected_count bigint;
  v_qr_count bigint;
  v_recent_clients jsonb;
begin
  if v_user_id is null then
    raise exception 'Authentication is required';
  end if;

  if p_period is null or p_period not in ('daily', 'monthly', 'yearly') then
    raise exception 'Invalid dashboard date filter';
  end if;

  if v_selected_date > v_today then
    v_selected_date := v_today;
  end if;

  v_today_start := v_today::timestamp at time zone 'Asia/Manila';
  v_tomorrow_start := (v_today + 1)::timestamp at time zone 'Asia/Manila';
  v_month_start := date_trunc('month', v_today::timestamp) at time zone 'Asia/Manila';
  v_next_month_start := (date_trunc('month', v_today::timestamp) + interval '1 month') at time zone 'Asia/Manila';
  v_year_start := date_trunc('year', v_today::timestamp) at time zone 'Asia/Manila';
  v_next_year_start := (date_trunc('year', v_today::timestamp) + interval '1 year') at time zone 'Asia/Manila';

  if p_period = 'monthly' then
    v_selected_date := date_trunc('month', v_selected_date::timestamp)::date;
    v_selected_start := v_selected_date::timestamp at time zone 'Asia/Manila';
    v_selected_end := (v_selected_date + interval '1 month') at time zone 'Asia/Manila';
  elsif p_period = 'yearly' then
    v_selected_date := date_trunc('year', v_selected_date::timestamp)::date;
    v_selected_start := v_selected_date::timestamp at time zone 'Asia/Manila';
    v_selected_end := (v_selected_date + interval '1 year') at time zone 'Asia/Manila';
  else
    v_selected_start := v_selected_date::timestamp at time zone 'Asia/Manila';
    v_selected_end := (v_selected_date + 1)::timestamp at time zone 'Asia/Manila';
  end if;

  select
    count(*),
    count(*) filter (where c.gender = 'Male'),
    count(*) filter (where c.gender = 'Female'),
    count(*) filter (where c.created_at >= v_today_start and c.created_at < v_tomorrow_start),
    count(*) filter (where c.created_at >= v_month_start and c.created_at < v_next_month_start),
    count(*) filter (where c.created_at >= v_year_start and c.created_at < v_next_year_start),
    count(*) filter (where c.created_at >= v_selected_start and c.created_at < v_selected_end)
  into v_total, v_male, v_female, v_today_count, v_month_count, v_year_count, v_selected_count
  from public.clients c
  where c.owner_id = v_user_id;

  select count(*)
  into v_qr_count
  from public.qr_tokens q
  join public.clients c on c.id = q.client_id
  where c.owner_id = v_user_id;

  select coalesce(jsonb_agg(to_jsonb(recent)), '[]'::jsonb)
  into v_recent_clients
  from (
    select c.id, c.full_name, c.contact_number, c.gender, c.profile_url, c.created_at
    from public.clients c
    where c.owner_id = v_user_id
      and c.created_at >= v_selected_start
      and c.created_at < v_selected_end
    order by c.created_at desc
    limit 6
  ) recent;

  return jsonb_build_object(
    'total_clients', v_total,
    'male_clients', v_male,
    'female_clients', v_female,
    'qr_codes', v_qr_count,
    'today_count', v_today_count,
    'month_count', v_month_count,
    'year_count', v_year_count,
    'selected_count', v_selected_count,
    'selected_date', v_selected_date,
    'today_date', v_today,
    'recent_clients', v_recent_clients
  );
end;
$$;

revoke all on function public.get_dashboard_data(text, date) from public, anon;
grant execute on function public.get_dashboard_data(text, date) to authenticated;

create or replace function public.get_public_client(p_token text)
returns jsonb
language sql
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'full_name', c.full_name,
    'profile_url', c.profile_url,
    'contact_number', case when c.share_contact then c.contact_number else null end,
    'gender', case when c.share_gender then c.gender else null end,
    'address', case when c.share_address then c.address else null end,
    'forest_product_type', c.forest_product_type,
    'total_board_feet', c.total_board_feet,
    'approved_by_name', c.approved_by_name,
    'documents', case when c.documents_public then
      coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name, 'file_path', d.file_path, 'mime_type', d.mime_type))
        from public.client_documents d where d.client_id = c.id), '[]'::jsonb)
      else '[]'::jsonb end
  )
  from public.qr_tokens q
  join public.clients c on c.id = q.client_id
  where q.token = p_token
    and q.active = true
    and (q.expires_at is null or q.expires_at > now())
  limit 1;
$$;

revoke all on function public.get_public_client(text) from public;
grant execute on function public.get_public_client(text) to anon, authenticated;

commit;
