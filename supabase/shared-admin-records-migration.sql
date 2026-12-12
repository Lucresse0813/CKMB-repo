begin;

alter table public.clients
  add column if not exists last_modified_by uuid references auth.users(id);

update public.clients
set last_modified_by = coalesce(last_modified_by, registered_by, owner_id),
    updated_at = coalesce(updated_at, created_at, now())
where last_modified_by is null;

alter table public.clients
  alter column last_modified_by set not null;

create index if not exists clients_created_at_idx
  on public.clients(created_at desc);
create index if not exists client_documents_client_created_idx
  on public.client_documents(client_id, created_at desc);

create table if not exists public.client_activity_log (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null,
  actor_id uuid not null references auth.users(id),
  actor_name text not null,
  action text not null check (action in ('CLIENT_CREATED', 'CLIENT_UPDATED', 'CLIENT_DELETED')),
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);

create index if not exists client_activity_log_client_created_idx
  on public.client_activity_log(client_id, created_at desc);

alter table public.client_activity_log enable row level security;
revoke all on table public.client_activity_log from public, anon, authenticated;
grant select on table public.client_activity_log to authenticated;

drop policy if exists "Users can view own clients" on public.clients;
drop policy if exists "Users can insert own clients" on public.clients;
drop policy if exists "Users can update own clients" on public.clients;
drop policy if exists "Users can delete own clients" on public.clients;
drop policy if exists "Authenticated admins can view shared clients" on public.clients;
drop policy if exists "Authenticated admins can insert shared clients" on public.clients;
drop policy if exists "Authenticated admins can update shared clients" on public.clients;
drop policy if exists "Authenticated admins can delete shared clients" on public.clients;
create policy "Authenticated admins can view shared clients"
  on public.clients for select to authenticated using (auth.uid() is not null);
create policy "Authenticated admins can insert shared clients"
  on public.clients for insert to authenticated with check (auth.uid() is not null);
create policy "Authenticated admins can update shared clients"
  on public.clients for update to authenticated
  using (auth.uid() is not null) with check (auth.uid() is not null);
create policy "Authenticated admins can delete shared clients"
  on public.clients for delete to authenticated using (auth.uid() is not null);

drop policy if exists "Users can view own qr tokens" on public.qr_tokens;
drop policy if exists "Users can insert own qr tokens" on public.qr_tokens;
drop policy if exists "Users can update own qr tokens" on public.qr_tokens;
drop policy if exists "Users can delete own qr tokens" on public.qr_tokens;
drop policy if exists "Authenticated admins can view shared QR tokens" on public.qr_tokens;
drop policy if exists "Authenticated admins can insert shared QR tokens" on public.qr_tokens;
drop policy if exists "Authenticated admins can update shared QR tokens" on public.qr_tokens;
drop policy if exists "Authenticated admins can delete shared QR tokens" on public.qr_tokens;
create policy "Authenticated admins can view shared QR tokens"
  on public.qr_tokens for select to authenticated using (auth.uid() is not null);
create policy "Authenticated admins can insert shared QR tokens"
  on public.qr_tokens for insert to authenticated with check (auth.uid() is not null);
create policy "Authenticated admins can update shared QR tokens"
  on public.qr_tokens for update to authenticated
  using (auth.uid() is not null) with check (auth.uid() is not null);
create policy "Authenticated admins can delete shared QR tokens"
  on public.qr_tokens for delete to authenticated using (auth.uid() is not null);

drop policy if exists "Users can view own documents" on public.client_documents;
drop policy if exists "Users can insert own documents" on public.client_documents;
drop policy if exists "Users can delete own documents" on public.client_documents;
drop policy if exists "Authenticated admins can view shared documents" on public.client_documents;
drop policy if exists "Authenticated admins can insert shared documents" on public.client_documents;
drop policy if exists "Authenticated admins can delete shared documents" on public.client_documents;
create policy "Authenticated admins can view shared documents"
  on public.client_documents for select to authenticated using (auth.uid() is not null);
create policy "Authenticated admins can insert shared documents"
  on public.client_documents for insert to authenticated with check (auth.uid() is not null);
create policy "Authenticated admins can delete shared documents"
  on public.client_documents for delete to authenticated using (auth.uid() is not null);

drop policy if exists "Users can view own activity" on public.client_activity_log;
drop policy if exists "Authenticated admins can view client activity" on public.client_activity_log;
create policy "Authenticated admins can view client activity"
  on public.client_activity_log for select to authenticated using (auth.uid() is not null);

create or replace function public.set_client_registration_details()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account_name text;
begin
  if auth.uid() is null then
    raise exception 'An authenticated administrator is required';
  end if;

  if tg_op = 'UPDATE' then
    new.owner_id := old.owner_id;
    new.registered_by := old.registered_by;
    new.approved_by_name := old.approved_by_name;
    new.created_at := old.created_at;
    new.last_modified_by := auth.uid();
    new.updated_at := now();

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

    new.owner_id := auth.uid();
    new.registered_by := auth.uid();
    new.approved_by_name := v_account_name;
    new.last_modified_by := auth.uid();
    new.created_at := now();
    new.updated_at := now();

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

create or replace function public.record_client_activity()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor_name text;
  v_client_id uuid;
begin
  if auth.uid() is null then
    raise exception 'An authenticated administrator is required';
  end if;

  select coalesce(
    nullif(btrim(p.full_name), ''),
    nullif(btrim(u.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(u.email), ''),
    nullif(btrim(u.phone), ''),
    'Account'
  )
  into v_actor_name
  from auth.users u
  left join public.profiles p on p.id = u.id
  where u.id = auth.uid();

  v_client_id := case when tg_op = 'DELETE' then old.id else new.id end;
  insert into public.client_activity_log (
    client_id, actor_id, actor_name, action, before_data, after_data
  ) values (
    v_client_id,
    auth.uid(),
    coalesce(v_actor_name, 'Account'),
    case tg_op
      when 'INSERT' then 'CLIENT_CREATED'
      when 'UPDATE' then 'CLIENT_UPDATED'
      else 'CLIENT_DELETED'
    end,
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) else null end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) else null end
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists clients_record_activity on public.clients;
create trigger clients_record_activity
after insert or update or delete on public.clients
for each row execute function public.record_client_activity();

drop policy if exists "Users manage own client files" on storage.objects;
drop policy if exists "Authenticated admins can read shared client files" on storage.objects;
drop policy if exists "Authenticated admins can upload shared client files" on storage.objects;
drop policy if exists "Authenticated admins can update shared client files" on storage.objects;
drop policy if exists "Authenticated admins can delete shared client files" on storage.objects;
create policy "Authenticated admins can read shared client files"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'client-files'
    and auth.uid() is not null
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
create policy "Authenticated admins can upload shared client files"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'client-files'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = 'clients'
    and exists (
      select 1 from public.clients c
      where c.id::text = (storage.foldername(name))[2]
    )
  );
create policy "Authenticated admins can update shared client files"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'client-files'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = 'clients'
    and exists (
      select 1 from public.clients c
      where c.id::text = (storage.foldername(name))[2]
    )
  )
  with check (
    bucket_id = 'client-files'
    and auth.uid() is not null
    and (storage.foldername(name))[1] = 'clients'
    and exists (
      select 1 from public.clients c
      where c.id::text = (storage.foldername(name))[2]
    )
  );
create policy "Authenticated admins can delete shared client files"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'client-files'
    and auth.uid() is not null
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
  from public.clients c;

  select count(*) into v_qr_count from public.qr_tokens;

  select coalesce(jsonb_agg(to_jsonb(recent)), '[]'::jsonb)
  into v_recent_clients
  from (
    select c.id, c.full_name, c.contact_number, c.gender, c.profile_url, c.created_at
    from public.clients c
    where c.created_at >= v_selected_start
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

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'clients'
    ) then
      execute 'alter publication supabase_realtime add table public.clients';
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'client_documents'
    ) then
      execute 'alter publication supabase_realtime add table public.client_documents';
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'qr_tokens'
    ) then
      execute 'alter publication supabase_realtime add table public.qr_tokens';
    end if;
  end if;
end;
$$;

commit;
