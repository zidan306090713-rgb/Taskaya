drop policy if exists laundry_upload_own on storage.objects;
create policy laundry_upload_own on storage.objects for insert to authenticated
  with check (bucket_id = 'providers'
              and (storage.foldername(name))[1] = (select auth.uid())::text
              and exists (select 1 from public.provider_profiles where id = (select auth.uid())));
drop policy if exists laundry_manage_own on storage.objects;
create policy laundry_manage_own on storage.objects for update to authenticated
  using (bucket_id = 'providers' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'providers' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists laundry_delete_own on storage.objects;
create policy laundry_delete_own on storage.objects for delete to authenticated
  using (bucket_id = 'providers' and (storage.foldername(name))[1] = (select auth.uid())::text);
