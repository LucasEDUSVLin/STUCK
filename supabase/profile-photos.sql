insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('stuck-profile-photos', 'stuck-profile-photos', false, 3145728,
        array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 3145728,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create policy "STUCK photos: read own" on storage.objects
for select to authenticated using (
  bucket_id = 'stuck-profile-photos' and name = (select auth.uid())::text || '/avatar'
);
create policy "STUCK photos: insert own" on storage.objects
for insert to authenticated with check (
  bucket_id = 'stuck-profile-photos' and name = (select auth.uid())::text || '/avatar'
);
create policy "STUCK photos: update own" on storage.objects
for update to authenticated using (
  bucket_id = 'stuck-profile-photos' and name = (select auth.uid())::text || '/avatar'
) with check (
  bucket_id = 'stuck-profile-photos' and name = (select auth.uid())::text || '/avatar'
);
