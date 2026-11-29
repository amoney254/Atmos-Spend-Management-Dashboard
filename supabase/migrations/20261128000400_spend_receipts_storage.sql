-- Phase 2: receipts bucket in Supabase Storage.
--
-- The app talks to storage through lib/storage (S3-style put / signed URL /
-- delete), so this bucket can be swapped for S3 later. Object keys are
-- <company_id>/<auth user id>/<uuid>-<file name>.
--   insert: into your own folder of a company you're an active member of
--   select: objects behind a receipts row you can see, or your own uploads
--   delete: your own uploads that no receipts row points at (failed attach);
--           attached receipts are append-only, like the rows
-- Skipped when the storage schema doesn't exist (plain Postgres / tests
-- without the storage shim).

do $do$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice 'storage schema not found; skipping receipts bucket';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('receipts', 'receipts', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'application/pdf'])
  on conflict (id) do nothing;

  execute $p$
    create policy receipts_objects_insert on storage.objects for insert to authenticated
      with check (
        bucket_id = 'receipts'
        and (storage.foldername(name))[2] = auth.uid()::text
        and (storage.foldername(name))[1] in (select c::text from spend.my_company_ids() c)
      )
  $p$;
  execute $p$
    create policy receipts_objects_select on storage.objects for select to authenticated
      using (bucket_id = 'receipts' and spend.can_read_receipt_object(name))
  $p$;
  execute $p$
    create policy receipts_objects_delete on storage.objects for delete to authenticated
      using (
        bucket_id = 'receipts'
        and (storage.foldername(name))[2] = auth.uid()::text
        and not exists (select 1 from spend.receipts r where r.storage_key = name)
      )
  $p$;
end
$do$;
