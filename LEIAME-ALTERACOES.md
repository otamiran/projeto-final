# Versão final — o que mudou

Esta versão reúne tudo o que foi combinado, em cima do projeto que você enviou
por último (zip de 14/11). **Substitua os arquivos do seu projeto por estes**
e envie ao GitHub com `git add -A` (há arquivos novos).

## 0. Para usar o FCA com IA: publicar a função (uma vez)

Siga `supabase/functions/gerar-fca/LEIAME.md`. Resumo com a Groq (grátis):
```
supabase secrets set IA_PROVEDOR=groq IA_API_KEY=gsk_SUA_CHAVE
supabase functions deploy gerar-fca --no-verify-jwt
```
Sem isso o botão ✨ aparece, mas mostra "A função de IA ainda não foi publicada".

## 1. Antes de publicar: rodar 1 SQL no Supabase

Para anexar fotos ao FCA, rode **`supabase/sql/fca_fotos.sql`** (Supabase →
SQL Editor → New query → Run). Cria a coluna `fotos` na tabela `fcas`.
Sem ele, FCAs **sem** foto continuam salvando normalmente; só o salvar **com**
foto mostra uma mensagem pedindo para rodar o SQL.

## 2. Para parar o ENVIO de notificações: rodar mais 1 SQL

O app já está com as notificações desligadas, mas o envio sai do servidor.
Rode **`supabase/sql/desligar_notificacoes.sql`**: remove o gatilho, apaga as
inscrições e **lista** qualquer outro webhook ainda ativo (como o de
`notificar-atendimento`, que o SQL não consegue apagar sozinho: se aparecer na
lista, apague pela tela Database → Webhooks do Supabase).

## 3. O que há de novo

| Pedido | Como ficou |
|---|---|
| FCA automático desligado | `GERAR_FCA_AUTOMATICO = false` em `src/utilitarios/constantes.js`. Vale para a aba Novo **e** para a ocorrência criada pela Ronda. Criar FCA manualmente na aba FCA continua igual. |
| Campo Equipamento no celular | Novo `CampoEquipamento.jsx`: a lista aparece **abaixo do campo** enquanto escreve (no lugar da barra em cima do teclado), com corretor/sugestões do teclado desligados. Vale em Ocorrência **e** Atividade. |
| Notificações desligadas | `NOTIFICACOES_ATIVAS = false` em `constantes.js`: sem botão 🔔, sem pedir permissão, sem avisos locais, e o aparelho cancela a inscrição push ao abrir. |
| Fotos no FCA | Botão de fotos no formulário do FCA (câmera/galeria, legenda). As fotos são reduzidas antes de enviar e aparecem no cartão do FCA. |
| FCA compartilhado como imagem | Botão **📲 Compartilhar imagem** no cartão do FCA: no celular abre o menu de compartilhar (WhatsApp) com a imagem anexada; no computador abre uma prévia com Baixar / Copiar imagem. |
| Layout da imagem do FCA | Formato de "ficha" com **as mesmas cores do app** (fundo escuro, cartões #181c25, faixa e títulos em âmbar, fontes IBM Plex): cabeçalho com equipamento e data, seções curtas lado a lado, fotos em 3 colunas com legenda numerada. **Sempre um único arquivo**: se o conteúdo for grande, continua numa **nova coluna ao lado** (colunas equilibradas, "CONTINUAÇÃO" no topo e "CONTINUA ›" no pé), nunca uma tira vertical. Código em `src/utilitarios/geradorImagemFCA.js`. |
| FCA com IA | Na aba FCA, botão **✨ Gerar com IA** (ao lado de "+ Novo"): abre a lista das **ocorrências abertas**, você escolhe uma e a IA escreve um **rascunho** do FCA, que abre no formulário **com a ocorrência ao lado** para revisar e salvar (nada é salvo sozinho). A chave da IA fica no **Supabase** (função `gerar-fca`), nunca no app, e a escolha da IA (Groq grátis, Gemini, Claude...) é feita só por segredos, no arquivo `supabase/functions/gerar-fca/config-ia.ts`. **Para funcionar, siga `supabase/functions/gerar-fca/LEIAME.md`** (criar a chave e publicar a função). Para esconder o botão: `FCA_COM_IA_ATIVA = false` em `constantes.js`. |
| FCA: "Método de verificação" | A seção 3 do FCA agora se chama **"Método de verificação"** (antes "Ações de verificação") no formulário, no cartão, no texto copiado e na imagem. Só o texto mudou: os dados continuam na mesma coluna do banco, então **não precisa de SQL** e os FCAs já salvos aparecem normalmente. |
| Escanear texto de foto mais confiável | O leitor agora **endireita a foto** antes de ler (foto girada 90°/180°/270° ou inclinada) e tenta uma segunda variante da imagem quando a confiança é baixa. Mostra a **confiança** da leitura e, se for baixa (< 60%), **não insere o texto** no campo: avisa e oferece "Inserir mesmo assim" / "Descartar". Letra manuscrita corrida continua sendo o limite deste leitor. Código em `src/utilitarios/lerTextoImagem.js` e `src/componentes/BotaoScanner.jsx`. |
| Sem o nome de quem preencheu o FCA | Não aparece na **imagem** nem no **texto copiado** do FCA (ficam só o equipamento e a data). Na imagem também não aparece o nome de quem aprovou/reprovou (só o resultado e a data). O cabeçalho do cartão na tela do app continua mostrando "por …". |
| Imagem dos relatórios | Botão **🖼 Imagem** ao lado do 📄 PDF (Abertos e Histórico) e nos relatórios de **Ronda** e **Manutenção em andamento**. |

Já estavam no seu projeto e foram mantidos: aba Buscar, Escanear (câmera +
galeria + correção de sombra) em atividade e ocorrência, 📲 compartilhar
ocorrência individual, proteção contra itens nulos.

## 4. Para ligar de novo no futuro
- FCA automático: `GERAR_FCA_AUTOMATICO = true`.
- Notificações: `NOTIFICACOES_ATIVAS = true` + rodar `supabase/sql/gatilho_manual_pg_net.sql`.

## 5. Arquivos removidos (não eram usados por nada)
- `src/paginas/PaginaNovo.jsx.bak`
- `src/utilitarios/BotaoScanner.jsx` (cópia solta; o certo é `componentes/`)
- `src/paginas/buscaOcorrencias.js` (cópia idêntica de `utilitarios/`)
- A pasta `projeto-final/` duplicada dentro do projeto.

## 6. Arquivos novos
`src/componentes/CampoEquipamento.jsx`, `src/componentes/ModalImagemCompartilhar.jsx`,
`src/utilitarios/geradorImagem.js`, `src/utilitarios/geradorImagemFCA.js`, `src/utilitarios/reduzirImagem.js`,
`src/componentes/ModalGerarFCA.jsx`, `src/utilitarios/gerarFcaComIA.js`, `src/utilitarios/ocorrenciasParaFCA.js`,
`supabase/functions/gerar-fca/` (5 arquivos `.ts` + `LEIAME.md`),
`supabase/sql/fca_fotos.sql`, `supabase/sql/desligar_notificacoes.sql`.
