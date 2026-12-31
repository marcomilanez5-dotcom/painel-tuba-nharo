-- ============================================================================
-- LIMPEZA DE DADOS DE TESTE EM PRODUÇÃO — BLOCO B
-- Projeto Supabase: nmfmpybxjpitteqhwqcy (PRODUCTION)
-- Criado em: 2026-12-29
--
-- STATUS: APROVADO PELO MARCO (com condições) — EXECUTADO EM 31/12/2026.
-- Pré-requisito: snapshot lógico local das 28 tabelas afetadas (339 linhas)
-- salvo em C:\Users\Usuario\AppData\Local\Temp\opencode\backup_pre_limpeza_20261231.json
-- (o projeto está no plano Free, sem backups diários nem PITR no Supabase).
--
-- Escopo (dados claramente de teste):
--   - Vendas de teste MUSE de 29/12/2026 (4 vendas de R$1,00) e seus itens;
--   - Lançamentos financeiros cancelados das vendas e do teste MUSE;
--   - Categoria/conta financeiras de teste MUSE e anexo teste-muse.pdf;
--   - Produtos/variantes MUSE e produtos antigos de teste (TESTE_PRODUTOS_ROLE,
--     "teste", "teste produto");
--   - Atletas/sessões/presenças antigas de teste e MUSE + modalidade MUSE;
--   - Atas antigas de teste ("Teste", "Teste Reunião") + chamadas e ata MUSE;
--   - Evento/lote MUSE, item de patrimônio MUSE e pessoa MUSE;
--   - 3 registros de reteste de 29/12: post Marketing, patrocinador (R$ 1,00)
--     e fornecedor "TESTE MUSE - APAGAR (reteste)".
--
-- FORA do escopo (listados para decisão separada do Marco, NÃO apagar aqui):
--   - 3 patrocinadores seed/suspeitos, 3 sócios seed/suspeitos, 2 posts e
--     2 links de mídia seed, 3 vendedores PIN seed e 6 produtos do catálogo
--     inicial ("Caneca Oficial..." etc.).
--
-- Observações operacionais:
--   1) ESTOQUE: as 4 vendas de teste consumiram 4 unidades da variante
--      9fa842f3-94fb-4cc4-8ee5-55f850525e85 (estoque atual = 1). Como o
--      produto de teste e8be9c79-0a03-4d68-aa73-b5c9b5a90165 e a variante
--      também serão excluídos, não há restauração de estoque. Se o produto for
--      mantido, devolver +4 ao estoque antes de excluir apenas as vendas.
--   2) FINANCEIRO: os 5 lançamentos já estão CANCELADO; o UPDATE abaixo é uma
--      trava de segurança porque o trigger finance_entries_before_delete
--      bloqueia exclusão de lançamento CONFIRMADO. Não há períodos fechados
--      (finance_closings = 0).
--   3) STORAGE: o anexo teste-muse.pdf está no bucket 'finance-receipts' no
--      caminho:
--        5e11c435-a967-4939-b70f-2a371ceb63c5/7cb7913f-1c4e-41b5-bfe3-f8860bed4bf6.pdf
--      Remover o arquivo pelo Dashboard/Storage API (ou pela tela de anexos)
--      além de rodar este SQL; apagar só a linha de storage.objects pode
--      deixar o arquivo órfão no bucket.
--   4) PATRIMÔNIO: os triggers trg_patrimony_items_no_delete e
--      trg_patrimony_movements_no_delete são desativados temporariamente
--      dentro da transação e reativados antes do COMMIT. Em erro/rollback os
--      triggers permanecem ativos.
--   5) AUDITORIA: finance_audit_log é PRESERVADO integralmente (decisão do
--      Marco); este script não altera nem remove nenhuma linha de auditoria.
--   6) Executar em janela de manutenção, com snapshot lógico prévio confirmado.
--      Todos os IDs são explícitos; não há TRUNCATE nem exclusão em cascata ampla.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1) FINANCEIRO: anexo -> lançamentos -> categoria/conta (auditoria preservada)
-- ---------------------------------------------------------------------------

update public.finance_entries
set status = 'CANCELADO',
    cancel_reason = coalesce(cancel_reason, 'Limpeza dados de teste (Bloco B)')
where id in (
  '5e11c435-a967-4939-b70f-2a371ceb63c5', -- TESTE MUSE - APAGAR (lancamento)
  'fd4262dc-4140-44ce-893c-e65a17945f82', -- Venda PDV #872b4039
  '12f80e38-878c-441c-841b-e580d2921832', -- Venda PDV #4b6e1000
  'ca8984d2-0c2b-4cf0-b80f-e213a0fc32db', -- Venda PDV #17840cd4
  '66610678-b495-4219-b445-416e0b1eef6c'  -- Venda PDV #bb147ae7
) and status = 'CONFIRMADO';

delete from public.finance_entry_attachments
where id = '0a6adde6-aa46-4737-a10d-277deb390e2a'
   or entry_id in (
     '5e11c435-a967-4939-b70f-2a371ceb63c5',
     'fd4262dc-4140-44ce-893c-e65a17945f82',
     '12f80e38-878c-441c-841b-e580d2921832',
     'ca8984d2-0c2b-4cf0-b80f-e213a0fc32db',
     '66610678-b495-4219-b445-416e0b1eef6c'
   );

delete from public.finance_entries
where id in (
  '5e11c435-a967-4939-b70f-2a371ceb63c5',
  'fd4262dc-4140-44ce-893c-e65a17945f82',
  '12f80e38-878c-441c-841b-e580d2921832',
  'ca8984d2-0c2b-4cf0-b80f-e213a0fc32db',
  '66610678-b495-4219-b445-416e0b1eef6c'
);

-- ---------------------------------------------------------------------------
-- 2) VENDAS DE TESTE: itens -> vendas (financeiro já removido acima)
-- ---------------------------------------------------------------------------

delete from public.sale_items
where id in (
  '213cc97a-dc8e-4c3c-8d75-7de0c859325e', -- venda 872b4039
  '0122f187-c236-4d27-b1fb-c217679ccc41', -- venda 4b6e1000
  '067cd161-062b-4ed0-8f5c-1af429c45751', -- venda 17840cd4
  'b9e9f84b-52df-4a89-9133-320255b5cf93'  -- venda bb147ae7
)
   or sale_id in (
     '872b4039-e406-4daf-8f26-63b34bfeb578',
     '4b6e1000-1aa5-481c-917a-765df3a1e4f9',
     '17840cd4-e50b-4385-8d56-0a47d85a994e',
     'bb147ae7-1ce1-4c31-a4c6-f152be5a4223'
   );

delete from public.sales
where id in (
  '872b4039-e406-4daf-8f26-63b34bfeb578',
  '4b6e1000-1aa5-481c-917a-765df3a1e4f9',
  '17840cd4-e50b-4385-8d56-0a47d85a994e',
  'bb147ae7-1ce1-4c31-a4c6-f152be5a4223'
);

-- ---------------------------------------------------------------------------
-- 3) PRODUTOS E VARIANTES DE TESTE
--    (vendas/itens já excluídos; cotações = 0; sem outras dependências)
-- ---------------------------------------------------------------------------

delete from public.product_variants
where id in (
  -- MUSE
  '97145db5-c35c-4e61-ade8-bb88b8ed133c', -- produto 78208d9a (inativo)
  '9fa842f3-94fb-4cc4-8ee5-55f850525e85', -- produto e8be9c79 (ativo, 4 vendas)
  -- TESTE_PRODUTOS_ROLE
  '8efdfa88-4450-4f8c-a3b9-d0bcab186119', -- produto 9a54e4ef
  '7c5011b2-e273-461a-8760-4a21d0abc456', -- produto 86538550
  '0994c2b3-e487-4f83-8f9d-b5bcef658ece', -- produto 175aa94e
  '76381f26-fa0c-4bca-9e02-87e559a5835a', -- produto d127cddd
  -- produto antigo inativo "teste" (5b7b6092)
  'e87d8235-6994-48b1-9e92-6b069f732ea2', -- G
  '3a7d6032-3ad9-4a1a-9566-e235752e060b', -- GG
  '6d8c5160-e1a9-4b9d-989f-23ba4716f35d', -- M
  'a11a58ef-05e8-4c78-ba42-9e6432d3614f', -- P
  -- produto antigo inativo "teste produto" (83e22fdc)
  '1b9172f2-1a36-4727-862b-b0e83715e3d0', -- G
  'f3caf768-c0f1-474e-a893-774437bb8bef', -- GG
  '52107e8b-6514-4f0d-a662-4e6a079b5d61', -- M
  '99592f24-c4c2-4be3-85aa-a7226abae2ff'  -- P
)
   or product_id in (
     '78208d9a-382d-4837-a01e-b44231349de9', -- TESTE MUSE - APAGAR (produto)
     'e8be9c79-0a03-4d68-aa73-b5c9b5a90165', -- TESTE MUSE - APAGAR (produto ativo)
     '9a54e4ef-a2a8-446b-8e62-0bd1442f54b0', -- TESTE_PRODUTOS_ROLE
     '86538550-5464-4726-be70-f54504cddfb5', -- TESTE_PRODUTOS_ROLE
     '175aa94e-30a5-42f3-8dfb-fb0da8d86324', -- TESTE_PRODUTOS_ROLE
     'd127cddd-51ce-474e-a14c-8e033b77beba', -- TESTE_PRODUTOS_ROLE
     '5b7b6092-7f92-40fc-98c4-cd7acf448c28', -- teste
     '83e22fdc-91a6-4e5a-a103-fbb5d053d1af'  -- teste produto
   );

delete from public.products
where id in (
  '78208d9a-382d-4837-a01e-b44231349de9',
  'e8be9c79-0a03-4d68-aa73-b5c9b5a90165',
  '9a54e4ef-a2a8-446b-8e62-0bd1442f54b0',
  '86538550-5464-4726-be70-f54504cddfb5',
  '175aa94e-30a5-42f3-8dfb-fb0da8d86324',
  'd127cddd-51ce-474e-a14c-8e033b77beba',
  '5b7b6092-7f92-40fc-98c4-cd7acf448c28',
  '83e22fdc-91a6-4e5a-a103-fbb5d053d1af'
);

-- ---------------------------------------------------------------------------
-- 4) FINANCEIRO: categoria e conta de teste MUSE (sem lançamentos restantes)
-- ---------------------------------------------------------------------------

delete from public.finance_categories
where id = '4dc671e9-a14e-430d-a727-00dd75b7b21b'; -- TESTE MUSE - APAGAR (categoria editada)

delete from public.finance_accounts
where id = 'ef1a8075-2dfa-414e-bbef-44e4037fb4f8'; -- TESTE MUSE - APAGAR (conta)

-- ---------------------------------------------------------------------------
-- 5) ESPORTES: presenças -> sessões -> vínculos -> atletas -> modalidade MUSE
-- ---------------------------------------------------------------------------

delete from public.sports_attendance
where id in (
  -- MUSE
  '7451d515-6ee4-4241-8d08-d11f5d772663',
  -- antigos: sessões 2026-11-25 e 2026-12-01
  '2e4c3e7f-88b6-4c25-ac05-cad2c05278e2',
  '6213af4d-ded3-47c2-a74e-c624ffd54e29',
  '950429f9-9515-4cdf-903b-6f428d51f746',
  'fbe5a671-caba-4070-bba1-1ebf44ee72f5'
);

delete from public.sports_training_sessions
where id in (
  'd5029be7-988f-48a9-8109-62bce7df3f9a', -- MUSE 2026-12-29
  'a127629d-8d52-4bf4-bc49-00a575542e79', -- 2026-12-01
  'b001ee18-b141-4d4a-9a3f-6276e677fc6c'  -- 2026-11-25
);

delete from public.sports_athlete_modalities
where id in (
  'ce7242f1-badc-45e8-a640-8050d3b8e351', -- MUSE
  '1debc2d4-a32e-4b5d-b689-10418f8995c4', -- Teste 1 / Vôlei Feminino
  'c22ad0bd-8b76-4751-b930-0035ae23f02a', -- Teste 1 / Futsal Feminino
  '6d2607c1-924d-4530-86e5-5da2a4a1fc7f', -- Teste 2 / Futsal Feminino
  'de7263cf-74e3-4033-9f57-b20e5ec2b4e1'  -- Teste 2 / Vôlei Feminino
);

delete from public.sports_athletes
where id in (
  '6e2652d5-7612-419d-b27d-f66a1669ed2f', -- TESTE MUSE - APAGAR (atleta)
  'dbd796a2-cf93-41e3-90ff-f1a3af4bf763', -- Teste 1
  '7eb82150-f143-42c4-a521-d8d937ebb553'  -- Teste 2
);

delete from public.sports_modalities
where id = '4c2ec5cd-2b5d-4b80-a03f-dd9a8e9964bd'; -- TESTE MUSE - APAGAR (modalidade)

-- ---------------------------------------------------------------------------
-- 6) SECRETARIA: chamadas -> atas de teste (MUSE e antigas)
-- ---------------------------------------------------------------------------

delete from public.meeting_attendance
where id in (
  '232d66d3-5571-4b8c-8ef0-8ffa6210e489',
  '2943ecac-06ad-45b3-8482-5a65a56ba16d',
  '302cbceb-9eca-4431-82be-cdac299b38c0',
  '3796b02f-6e4b-40f4-a1b4-1273205c3b29',
  '491012cc-ee98-438a-82de-de1216aca8e0',
  '69dea539-5460-4cf3-87e8-9d32ea8dee66',
  '900945a2-bc13-4586-9085-9f9a623359d1',
  '918cca40-a507-4386-9368-5e39eeac9da0',
  'de0725e5-c0a2-497c-845e-6319525ed7a3'
)
   or meeting_id = '1a7d0342-04d1-470a-b473-c7ad550d7fd2'; -- Teste Reunião

delete from public.meeting_minutes
where id in (
  '71d47ef2-9603-4ebb-9ecd-0cbeb128b0ff', -- TESTE MUSE - APAGAR (ata)
  '28b35927-8eef-437e-9f3f-d4c0a846da84', -- Teste
  '1a7d0342-04d1-470a-b473-c7ad550d7fd2'  -- Teste Reunião
);

-- ---------------------------------------------------------------------------
-- 7) EVENTOS: filhos -> lote -> evento MUSE
-- ---------------------------------------------------------------------------

delete from public.party_nittio_tickets
where party_id = 'dc6eaf02-cde8-4479-81df-a3e78b50e4da';

delete from public.party_ticket_sales
where party_id = 'dc6eaf02-cde8-4479-81df-a3e78b50e4da';

delete from public.party_expenses
where party_id = 'dc6eaf02-cde8-4479-81df-a3e78b50e4da';

delete from public.party_batches
where id = '0e3898b4-57bb-4ff6-bf3b-95b32ace7fce'
   or party_id = 'dc6eaf02-cde8-4479-81df-a3e78b50e4da';

delete from public.parties_events
where id = 'dc6eaf02-cde8-4479-81df-a3e78b50e4da'; -- TESTE MUSE - APAGAR (evento)

-- ---------------------------------------------------------------------------
-- 8) PATRIMÔNIO: item MUSE (sem movimentações; triggers reativados abaixo)
-- ---------------------------------------------------------------------------

alter table public.patrimony_items disable trigger trg_patrimony_items_no_delete;
alter table public.patrimony_movements disable trigger trg_patrimony_movements_no_delete;

delete from public.patrimony_movements
where item_id = '84d84261-de09-4216-acda-2c1c28ce70b0';

delete from public.patrimony_items
where id = '84d84261-de09-4216-acda-2c1c28ce70b0'; -- AAAMCTN-0001 / TESTE MUSE - APAGAR (patrimonio)

alter table public.patrimony_items enable trigger trg_patrimony_items_no_delete;
alter table public.patrimony_movements enable trigger trg_patrimony_movements_no_delete;

-- ---------------------------------------------------------------------------
-- 9) DIRETÓRIO DE PESSOAS: pessoa MUSE desativada
-- ---------------------------------------------------------------------------

delete from public.people_directory
where id = '0142ea00-ecb5-4871-b1bd-539c67a6f9bd'; -- TESTE MUSE - APAGAR (pessoa)

-- ---------------------------------------------------------------------------
-- 10) RETESTE BLOCO A (29/12): post Marketing, patrocinador e fornecedor
--     (sem lançamentos financeiros, cotações ou produtos vinculados)
-- ---------------------------------------------------------------------------

delete from public.marketing_posts
where id = '41c8eb87-dbf1-4bd6-9e71-e94570ea6f5f'; -- TESTE MUSE - APAGAR (reteste bloco A)

delete from public.sponsors_partners
where id = '8c175fcf-5c42-43f3-897a-cd95938257ac'; -- TESTE MUSE - APAGAR (reteste), R$ 1,00

delete from public.suppliers
where id = '6db4420b-a518-473b-804a-558b728d9616'; -- TESTE MUSE - APAGAR (reteste)

commit;

-- ============================================================================
-- VERIFICAÇÃO SUGERIDA APÓS EXECUÇÃO (todas devem retornar 0):
-- ============================================================================
-- select 'produtos_teste' chk, count(*) from public.products
--  where id in ('78208d9a-382d-4837-a01e-b44231349de9','e8be9c79-0a03-4d68-aa73-b5c9b5a90165',
--               '9a54e4ef-a2a8-446b-8e62-0bd1442f54b0','86538550-5464-4726-be70-f54504cddfb5',
--               '175aa94e-30a5-42f3-8dfb-fb0da8d86324','d127cddd-51ce-474e-a14c-8e033b77beba',
--               '5b7b6092-7f92-40fc-98c4-cd7acf448c28','83e22fdc-91a6-4e5a-a103-fbb5d053d1af')
-- union all
-- select 'vendas_teste', count(*) from public.sales
--  where id in ('872b4039-e406-4daf-8f26-63b34bfeb578','4b6e1000-1aa5-481c-917a-765df3a1e4f9',
--               '17840cd4-e50b-4385-8d56-0a47d85a994e','bb147ae7-1ce1-4c31-a4c6-f152be5a4223')
-- union all
-- select 'financeiro_teste', count(*) from public.finance_entries
--  where id in ('5e11c435-a967-4939-b70f-2a371ceb63c5','fd4262dc-4140-44ce-893c-e65a17945f82',
--               '12f80e38-878c-441c-841b-e580d2921832','ca8984d2-0c2b-4cf0-b80f-e213a0fc32db',
--               '66610678-b495-4219-b445-416e0b1eef6c')
-- union all
-- select 'esportes_teste', count(*) from public.sports_athletes
--  where id in ('6e2652d5-7612-419d-b27d-f66a1669ed2f','dbd796a2-cf93-41e3-90ff-f1a3af4bf763',
--               '7eb82150-f143-42c4-a521-d8d937ebb553')
-- union all
-- select 'atas_teste', count(*) from public.meeting_minutes
--  where id in ('71d47ef2-9603-4ebb-9ecd-0cbeb128b0ff','28b35927-8eef-437e-9f3f-d4c0a846da84',
--               '1a7d0342-04d1-470a-b473-c7ad550d7fd2')
-- union all
-- select 'patrimonio_teste', count(*) from public.patrimony_items
--  where id = '84d84261-de09-4216-acda-2c1c28ce70b0'
-- union all
-- select 'pessoa_teste', count(*) from public.people_directory
--  where id = '0142ea00-ecb5-4871-b1bd-539c67a6f9bd'
-- union all
-- select 'evento_teste', count(*) from public.parties_events
--  where id = 'dc6eaf02-cde8-4479-81df-a3e78b50e4da'
-- union all
-- select 'reteste_post', count(*) from public.marketing_posts
--  where id = '41c8eb87-dbf1-4bd6-9e71-e94570ea6f5f'
-- union all
-- select 'reteste_patrocinador', count(*) from public.sponsors_partners
--  where id = '8c175fcf-5c42-43f3-897a-cd95938257ac'
-- union all
-- select 'reteste_fornecedor', count(*) from public.suppliers
--  where id = '6db4420b-a518-473b-804a-558b728d9616'
-- union all
-- select 'auditoria_preservada', count(*) from public.finance_audit_log; -- deve permanecer 184
