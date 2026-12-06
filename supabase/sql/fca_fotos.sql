-- ════════════════════════════════════════════════════════════════════════════
-- FOTOS NO FCA
-- Rode no Supabase: Dashboard → SQL Editor → New query → Run
--
-- Cria a coluna que guarda as fotos anexadas a cada FCA, no mesmo formato das
-- fotos das ocorrências: lista de objetos { url, path, legenda }.
-- É seguro rodar mais de uma vez.
-- ════════════════════════════════════════════════════════════════════════════

alter table fcas
  add column if not exists fotos jsonb not null default '[]'::jsonb;

-- Faz o Supabase enxergar a coluna nova imediatamente (sem esperar o cache)
notify pgrst, 'reload schema';
