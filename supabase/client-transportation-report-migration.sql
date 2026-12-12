begin;

alter table public.clients
  add column if not exists vehicle_type text,
  add column if not exists plate_number text,
  add column if not exists destination text,
  add column if not exists consignee text,
  add column if not exists quantity numeric(15, 3),
  add column if not exists measurement_unit text not null default 'BF';

do $$
begin
  if exists (
    select 1 from pg_trigger
    where tgrelid = 'public.clients'::regclass
      and tgname = 'clients_set_registration_details'
      and not tgisinternal
  ) then
    execute 'alter table public.clients disable trigger clients_set_registration_details';
  end if;
  if exists (
    select 1 from pg_trigger
    where tgrelid = 'public.clients'::regclass
      and tgname = 'clients_record_activity'
      and not tgisinternal
  ) then
    execute 'alter table public.clients disable trigger clients_record_activity';
  end if;
end;
$$;

update public.clients
set measurement_unit = coalesce(nullif(measurement_unit, ''), 'BF'),
    quantity = coalesce(quantity, total_board_feet);

alter table public.clients
  alter column measurement_unit set default 'BF',
  alter column measurement_unit set not null;

do $$
begin
  if exists (
    select 1 from pg_trigger
    where tgrelid = 'public.clients'::regclass
      and tgname = 'clients_set_registration_details'
      and not tgisinternal
  ) then
    execute 'alter table public.clients enable trigger clients_set_registration_details';
  end if;
  if exists (
    select 1 from pg_trigger
    where tgrelid = 'public.clients'::regclass
      and tgname = 'clients_record_activity'
      and not tgisinternal
  ) then
    execute 'alter table public.clients enable trigger clients_record_activity';
  end if;
end;
$$;

update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png', 'application/pdf']::text[],
    file_size_limit = 10485760
where id = 'client-files';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'clients_measurement_unit_check'
      and conrelid = 'public.clients'::regclass
  ) then
    alter table public.clients
      add constraint clients_measurement_unit_check
      check (measurement_unit in ('BF', 'M3'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'clients_quantity_nonnegative_check'
      and conrelid = 'public.clients'::regclass
  ) then
    alter table public.clients
      add constraint clients_quantity_nonnegative_check
      check (quantity is null or quantity >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'clients_legacy_board_feet_unit_check'
      and conrelid = 'public.clients'::regclass
  ) then
    alter table public.clients
      add constraint clients_legacy_board_feet_unit_check
      check (total_board_feet is null or measurement_unit = 'BF');
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'clients_transport_text_length_check'
      and conrelid = 'public.clients'::regclass
  ) then
    alter table public.clients
      add constraint clients_transport_text_length_check
      check (
        (vehicle_type is null or char_length(vehicle_type) <= 80)
        and (plate_number is null or char_length(plate_number) <= 24)
        and (destination is null or char_length(destination) <= 240)
        and (consignee is null or char_length(consignee) <= 160)
      );
  end if;
end;
$$;

create or replace function public.set_client_registration_details()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_account_name text;
  v_client_fields_changed boolean;
begin
  if auth.uid() is null then
    raise exception 'An authenticated administrator is required';
  end if;

  if tg_op = 'UPDATE' then
    if new.total_board_feet is distinct from old.total_board_feet
      and new.quantity is not distinct from old.quantity
      and new.measurement_unit is not distinct from old.measurement_unit then
      new.quantity := new.total_board_feet;
      new.measurement_unit := 'BF';
    end if;

    new.owner_id := old.owner_id;
    new.registered_by := old.registered_by;
    new.approved_by_name := old.approved_by_name;
    new.created_at := old.created_at;
    new.last_modified_by := auth.uid();
    new.updated_at := now();

    v_client_fields_changed :=
      new.forest_product_type is distinct from old.forest_product_type
      or new.quantity is distinct from old.quantity
      or new.measurement_unit is distinct from old.measurement_unit;

    if v_client_fields_changed then
      if new.forest_product_type is null or btrim(new.forest_product_type) = '' then
        raise exception 'Type of forest product is required';
      end if;
      if new.quantity is null or new.quantity < 0 then
        raise exception 'Quantity must be zero or greater';
      end if;
      if new.measurement_unit not in ('BF', 'M3') then
        raise exception 'Choose Board Feet or Cubic Meter as the measurement unit';
      end if;
      if new.measurement_unit = 'BF' and new.quantity <> round(new.quantity, 2) then
        raise exception 'Board Feet quantity can have up to two decimal places';
      end if;
    end if;

    if new.quantity is distinct from old.quantity
      or new.measurement_unit is distinct from old.measurement_unit
      or new.total_board_feet is distinct from old.total_board_feet then
      new.total_board_feet :=
        case when new.measurement_unit = 'BF' then new.quantity else null end;
    end if;
  else
    if new.quantity is null and new.total_board_feet is not null then
      new.quantity := new.total_board_feet;
      new.measurement_unit := 'BF';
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

    new.owner_id := auth.uid();
    new.registered_by := auth.uid();
    new.approved_by_name := v_account_name;
    new.last_modified_by := auth.uid();
    new.created_at := now();
    new.updated_at := now();

    if new.forest_product_type is null or btrim(new.forest_product_type) = '' then
      raise exception 'Type of forest product is required';
    end if;
    if new.quantity is null or new.quantity < 0 then
      raise exception 'Quantity must be zero or greater';
    end if;
    if new.measurement_unit not in ('BF', 'M3') then
      raise exception 'Choose Board Feet or Cubic Meter as the measurement unit';
    end if;
    if new.measurement_unit = 'BF' and new.quantity <> round(new.quantity, 2) then
      raise exception 'Board Feet quantity can have up to two decimal places';
    end if;

    new.total_board_feet :=
      case when new.measurement_unit = 'BF' then new.quantity else null end;
  end if;

  return new;
end;
$$;

drop trigger if exists clients_set_registration_details on public.clients;
create trigger clients_set_registration_details
before insert or update on public.clients
for each row execute function public.set_client_registration_details();

create table if not exists public.client_email_activity_log (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references public.clients(id) on delete set null,
  client_name text not null,
  requested_by uuid references auth.users(id) on delete set null,
  recipient_email text not null,
  subject text not null,
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed')),
  provider_message_id text,
  error_code text,
  attempted_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists client_email_activity_client_attempted_idx
  on public.client_email_activity_log(client_id, attempted_at desc);

alter table public.client_email_activity_log enable row level security;
revoke all on public.client_email_activity_log from public, anon, authenticated;
grant select on public.client_email_activity_log to authenticated;
grant all on public.client_email_activity_log to service_role;

drop policy if exists "Admins can view client email activity" on public.client_email_activity_log;
create policy "Admins can view client email activity"
  on public.client_email_activity_log for select to authenticated
  using (public.current_user_role() = 'admin');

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
    'quantity', c.quantity,
    'measurement_unit', c.measurement_unit,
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

grant execute on function public.get_public_client(text) to anon, authenticated;

commit;
