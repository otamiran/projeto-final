-- ════════════════════════════════════════════════════════════════════════════
-- DESLIGAR O ENVIO DE NOTIFICAÇÕES (lado do servidor / Supabase)
-- Rode no Supabase: Dashboard → SQL Editor → New query → Run
--
-- O app já foi desligado pela chave NOTIFICACOES_ATIVAS = false
-- (src/utilitarios/constantes.js): não pede permissão, não mostra avisos e
-- cada aparelho cancela a própria inscrição push ao abrir. Este SQL para o
-- ENVIO pelo servidor, para que nada mais seja disparado.
-- ════════════════════════════════════════════════════════════════════════════

-- 1) Remove o gatilho que chamava a Edge Function notificar-ocorrencia
--    (criado por supabase/sql/gatilho_manual_pg_net.sql)
drop trigger if exists trigger_notificar_ocorrencia on relatorios_abertos;
drop function if exists notificar_nova_ocorrencia();

-- 2) Apaga todas as inscrições push guardadas (aparelhos que ainda estavam
--    inscritos deixam de receber qualquer coisa)
do $$
begin
  if to_regclass('public.push_inscricoes') is not null then
    delete from public.push_inscricoes;
  end if;
end $$;

-- 3) DIAGNÓSTICO — lista gatilhos que ainda chamam funções por HTTP.
--    Webhooks criados pela tela "Database → Webhooks" do Supabase (como o da
--    função notificar-atendimento) aparecem aqui. Se aparecer algum, apague
--    pela própria tela de Webhooks, ou rode, trocando pelos nomes listados:
--      drop trigger "NOME_DO_GATILHO" on public.NOME_DA_TABELA;
select event_object_table as tabela,
       trigger_name       as gatilho,
       event_manipulation as evento
from information_schema.triggers
where action_statement ilike '%http_request%'
   or action_statement ilike '%net.http%'
   or action_statement ilike '%notificar%'
order by 1, 2;

-- Para LIGAR de novo no futuro: NOTIFICACOES_ATIVAS = true no app e rode
-- supabase/sql/gatilho_manual_pg_net.sql (recria o gatilho).
