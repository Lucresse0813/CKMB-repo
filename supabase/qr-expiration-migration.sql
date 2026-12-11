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
