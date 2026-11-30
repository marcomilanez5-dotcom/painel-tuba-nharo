-- Migração idempotente: garante coluna ativo em products
-- Produtos não são removidos; ativo=false arquiva/oculta do catálogo.

alter table public.products
  add column if not exists ativo boolean not null default true;

update public.products set ativo = true where ativo is null;

notify pgrst, 'reload schema';
