// Liga/desliga a aba "Almox" em toda a aplicação — deixe `false` para
// desativá-la (some do menu e da navegação) sem precisar apagar o código;
// volte para `true` quando quiser reativá-la.
export const ABA_ALMOX_ATIVA = false

// Liga/desliga a aba "Ronda" (módulo de ronda de produção/manutenção),
// visível para todos os grupos (produção, manutenção e admin).
export const ABA_RONDA_ATIVA = true

// Liga/desliga a geração AUTOMÁTICA de FCA a partir de ocorrências.
//   false → preencher uma ocorrência (aba Novo) ou concluir um atendimento da
//           Ronda NÃO cria mais um FCA sozinho. Os FCAs continuam podendo ser
//           criados manualmente na aba FCA (botão de novo FCA).
//   true  → comportamento antigo: toda ocorrência nova gera um FCA pendente.
export const GERAR_FCA_AUTOMATICO = false

// Liga/desliga TODAS as notificações do app (push com o app fechado, avisos
// locais de nova ocorrência/atividade e de atendimento de manutenção, e o
// botão 🔔 da barra superior).
//   false → o app não pede permissão, não mostra notificações e cancela a
//           inscrição push que o aparelho ainda tiver. Para parar também o
//           ENVIO pelo servidor, rode supabase/sql/desligar_notificacoes.sql.
//   true  → comportamento antigo (veja NOTIFICACOES_PUSH.md).
export const NOTIFICACOES_ATIVAS = false

// Liga/desliga o botão "✨ Gerar com IA" da aba FCA (rascunho de FCA feito por
// IA a partir de uma ocorrência aberta). Precisa da função gerar-fca publicada
// no Supabase — veja supabase/functions/gerar-fca/LEIAME.md.
export const FCA_COM_IA_ATIVA = true

// Opções do campo "Modo de Falha" em ocorrências
export const MODOS_FALHA = ['Elétrico', 'Mecânico', 'Automação', 'Operacional', 'Outro']

// Opções do campo "Impacto" em ocorrências
export const IMPACTOS = ['Parada total', 'Redução de capacidade', 'Sem impacto']

// Opções do campo "Tipo de Intervenção" em ocorrências
export const TIPOS_INTERVENCAO = ['Corretiva', 'Preventiva', 'Acompanhamento']

// Opções do campo "Status" em atividades
export const STATUS_ATIVIDADE = ['Concluída', 'Em andamento', 'Pendente']

// Emoji para cada status — usado na mensagem de texto
export const EMOJI_STATUS = {
  Concluída: '✅',
  'Em andamento': '🔄',
  Pendente: '⏳',
}

// Classe CSS para colorir os botões de status
export const COR_STATUS = {
  Concluída: 'verde',
  'Em andamento': 'azul',
  Pendente: 'vermelho',
}

// Usuários do sistema
// ⚠️ Para produção real: use Supabase Auth com e-mail/senha
export const USUARIOS = [
  {
    login: 'manutencao', // nome digitado na tela de login
    senha: 'turno123', // senha (em produção real, nunca deixe aqui)
    nome: 'Manutenção', // nome exibido no app
    perfil: 'usuario', // 'usuario' = pode criar/editar apenas seus itens
  },
  {
    login: 'admin',
    senha: 'admin999',
    nome: 'Administrador',
    perfil: 'admin', // 'admin' = pode excluir qualquer coisa
  },
]

// Chave para salvar a sessão no navegador (localStorage)
export const CHAVE_SESSAO = 'turno_sessao'

// Nomes das tabelas do módulo Almoxarifado no Supabase
export const TABELA_LISTA  = 'almoxarifado_lista'
export const TABELA_OBS    = 'almoxarifado_descs'

// Senha do modo administrador (troque aqui quando precisar)
export const SENHA_ADMIN   = 'Alpa'

// Chave do loca     lStorage para persistir a sessão admin
export const CHAVE_ADMIN   = 'almox-admin-auth'

// Quantidade de linhas por requisição ao Supabase (paginação)
export const PAGINA        = 1000

// Quantidade de linhas por lote no insert em massa (importação)
export const LOTE           = 500