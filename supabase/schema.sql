create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null,
  contact_number text not null,
  gender text not null check (gender in ('Male', 'Female')),
  address text not null,
  profile_url text,
  share_contact boolean not null default false,
  share_gender boolean not null default false,
  share_address boolean not null default false,
  documents_public boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.qr_tokens (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null unique references public.clients(id) on delete cascade,
  token text not null unique,
  active boolean not null default true,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.qr_tokens add column if not exists expires_at timestamptz;

create table if not exists public.client_documents (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  file_path text not null,
  mime_type text,
  size_bytes bigint,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.clients enable row level security;
alter table public.qr_tokens enable row level security;
alter table public.client_documents enable row level security;

create policy "Users can view own profile" on public.profiles for select using (auth.uid() = id);
create policy "Users can insert own profile" on public.profiles for insert with check (auth.uid() = id);
create policy "Users can update own profile" on public.profiles for update using (auth.uid() = id);

create policy "Users can view own clients" on public.clients for select using (auth.uid() = owner_id);
create policy "Users can insert own clients" on public.clients for insert with check (auth.uid() = owner_id);
create policy "Users can update own clients" on public.clients for update using (auth.uid() = owner_id);
create policy "Users can delete own clients" on public.clients for delete using (auth.uid() = owner_id);

create policy "Users can view own qr tokens" on public.qr_tokens for select using (auth.uid() = (select owner_id from public.clients where id = client_id));
create policy "Users can insert own qr tokens" on public.qr_tokens for insert with check (auth.uid() = (select owner_id from public.clients where id = client_id));
create policy "Users can update own qr tokens" on public.qr_tokens for update using (auth.uid() = (select owner_id from public.clients where id = client_id));
create policy "Users can delete own qr tokens" on public.qr_tokens for delete using (auth.uid() = (select owner_id from public.clients where id = client_id));

create policy "Users can view own documents" on public.client_documents for select using (auth.uid() = owner_id);
create policy "Users can insert own documents" on public.client_documents for insert with check (auth.uid() = owner_id);
create policy "Users can delete own documents" on public.client_documents for delete using (auth.uid() = owner_id);

grant usage on schema public to anon, authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.qr_tokens to authenticated;
grant select, insert, delete on public.client_documents to authenticated;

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

insert into storage.buckets (id, name, public)
values ('client-files', 'client-files', false)
on conflict (id) do nothing;

create policy "Users manage own client files" on storage.objects
for all using (bucket_id = 'client-files' and auth.uid()::text = (storage.foldername(name))[1])
with check (bucket_id = 'client-files' and auth.uid()::text = (storage.foldername(name))[1]);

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
