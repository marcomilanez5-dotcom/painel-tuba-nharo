-- ============================================================================
-- Financeiro Tubá-Nharô — Fase 1 (anexos/comprovantes)
-- Aplicar depois de 20261127_01_financeiro_core.sql.
--
-- Bucket privado: finance-receipts
-- Limite: 10 MB por arquivo
-- Tipos: PDF, JPG, PNG, WebP
-- Convenção de path: {entry_id}/{uuid}.{ext}
-- ============================================================================

do $bucket$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage.buckets ausente; bucket finance-receipts não criado.';
    return;
  end if;

  insert into storage.buckets (
    id, name, public, file_size_limit, allowed_mime_types
  ) values (
    'finance-receipts',
    'finance-receipts',
    false,
    10485760,
    array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
  )
  on conflict (id) do update
    set public = false,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

  raise notice 'Bucket finance-receipts garantido (privado, 10 MB, PDF/JPG/PNG/WebP).';
end
$bucket$;

do $policies$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage.objects ausente; policies de storage não criadas.';
    return;
  end if;

  execute $pol$drop policy if exists "finance-receipts: leitura" on storage.objects$pol$;
  execute $pol$create policy "finance-receipts: leitura"
    on storage.objects for select to authenticated
    using (bucket_id = 'finance-receipts' and public.is_financeiro())$pol$;

  execute $pol$drop policy if exists "finance-receipts: insert" on storage.objects$pol$;
  execute $pol$create policy "finance-receipts: insert"
    on storage.objects for insert to authenticated
    with check (bucket_id = 'finance-receipts' and public.is_financeiro())$pol$;

  execute $pol$drop policy if exists "finance-receipts: update" on storage.objects$pol$;
  execute $pol$create policy "finance-receipts: update"
    on storage.objects for update to authenticated
    using (bucket_id = 'finance-receipts' and public.is_financeiro())
    with check (bucket_id = 'finance-receipts' and public.is_financeiro())$pol$;

  execute $pol$drop policy if exists "finance-receipts: delete" on storage.objects$pol$;
  execute $pol$create policy "finance-receipts: delete"
    on storage.objects for delete to authenticated
    using (bucket_id = 'finance-receipts' and public.is_financeiro())$pol$;

  raise notice 'Policies do bucket finance-receipts garantidas.';
end
$policies$;

notify pgrst, 'reload schema';
