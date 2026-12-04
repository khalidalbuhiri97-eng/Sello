insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('sello-training','sello-training',false,20971520,array['text/plain','text/markdown','text/csv','application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict(id) do update set public=false,file_size_limit=20971520,allowed_mime_types=excluded.allowed_mime_types;
drop policy if exists sello_training_member_read on storage.objects;
create policy sello_training_member_read on storage.objects for select to authenticated
using(bucket_id='sello-training' and exists(select 1 from public.tenant_members tm where tm.tenant_id::text=split_part(name,'/',1) and tm.user_id=(select auth.uid())));
drop policy if exists sello_training_manager_insert on storage.objects;
create policy sello_training_manager_insert on storage.objects for insert to authenticated
with check(bucket_id='sello-training' and exists(select 1 from public.tenant_members tm where tm.tenant_id::text=split_part(name,'/',1) and tm.user_id=(select auth.uid()) and tm.role=any(array['owner','admin','manager']::text[])));
drop policy if exists sello_training_manager_update on storage.objects;
create policy sello_training_manager_update on storage.objects for update to authenticated
using(bucket_id='sello-training' and exists(select 1 from public.tenant_members tm where tm.tenant_id::text=split_part(name,'/',1) and tm.user_id=(select auth.uid()) and tm.role=any(array['owner','admin','manager']::text[])))
with check(bucket_id='sello-training' and exists(select 1 from public.tenant_members tm where tm.tenant_id::text=split_part(name,'/',1) and tm.user_id=(select auth.uid()) and tm.role=any(array['owner','admin','manager']::text[])));
drop policy if exists sello_training_manager_delete on storage.objects;
create policy sello_training_manager_delete on storage.objects for delete to authenticated
using(bucket_id='sello-training' and exists(select 1 from public.tenant_members tm where tm.tenant_id::text=split_part(name,'/',1) and tm.user_id=(select auth.uid()) and tm.role=any(array['owner','admin','manager']::text[])));