begin;

drop policy if exists "Authenticated admins can read shared client files" on storage.objects;
drop policy if exists "Authenticated admins can delete shared client files" on storage.objects;
drop policy if exists "Admins can read shared client files" on storage.objects;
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
           where d.client_id = c.id
             and d.file_path = storage.objects.name
         )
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
           where d.client_id = c.id
             and d.file_path = storage.objects.name
         )
    )
  );

commit;
