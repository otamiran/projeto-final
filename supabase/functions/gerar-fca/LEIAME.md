# FCA com IA — como publicar e escolher a IA

Na aba **FCA** existe o botão **✨ Gerar com IA**. Ele abre a lista das
**ocorrências abertas**; você escolhe uma e a IA escreve um **rascunho** do FCA
(fato, causas, método de verificação, ação corretiva, ações futuras e resultado).
O rascunho abre no formulário, com a ocorrência ao lado, para você **revisar e
salvar** — nada é salvo sozinho.

A chave da IA fica guardada **no Supabase** (nunca dentro do app). Por isso a
função `gerar-fca` precisa ser publicada uma vez.

---------------------------------------------------------------------------

## 1. Qual IA usar — tudo separado em `config-ia.ts`

A escolha da IA é feita por **segredos do Supabase**, sem mexer em código. Para
começar com a **Groq (plano grátis)**:

1. Crie uma conta e uma chave em **console.groq.com** (menu *API Keys*).
2. No terminal, dentro da pasta do projeto:

```bash
supabase login
supabase link --project-ref SEU_PROJECT_REF        # só na primeira vez

supabase secrets set IA_PROVEDOR=groq IA_API_KEY=gsk_COLE_SUA_CHAVE_AQUI
supabase functions deploy gerar-fca --no-verify-jwt
```

Pronto. O botão ✨ já funciona no app.

### Trocar de IA depois (sem mexer no app nem no código)

| Quero usar | Comandos |
|---|---|
| **Groq** (grátis) | `supabase secrets set IA_PROVEDOR=groq IA_API_KEY=...` |
| **Gemini** (grátis) | `supabase secrets set IA_PROVEDOR=gemini IA_API_KEY=... IA_MODELO=<modelo>` |
| **Cerebras** (grátis) | `supabase secrets set IA_PROVEDOR=cerebras IA_API_KEY=... IA_MODELO=<modelo>` |
| **OpenRouter** (modelos `:free`) | `supabase secrets set IA_PROVEDOR=openrouter IA_API_KEY=... IA_MODELO=<modelo>:free` |
| **Claude** (pago) | `supabase secrets set IA_PROVEDOR=anthropic IA_API_KEY=...` (padrão `claude-sonnet-5-5`; mais barato: `IA_MODELO=claude-haiku-5-5`) |
| **OpenAI** (pago) | `supabase secrets set IA_PROVEDOR=openai IA_API_KEY=... IA_MODELO=<modelo>` |
| Qualquer IA compatível com OpenAI | `IA_PROVEDOR=personalizado IA_URL_BASE=https://... IA_MODELO=... IA_API_KEY=...` |

Depois de trocar segredos, se o app ainda usar a IA antiga, rode de novo
`supabase functions deploy gerar-fca --no-verify-jwt`.

Todos os segredos aceitos (tempo limite, fotos, limite por minuto...) estão
listados no topo de `config-ia.ts`.

### Os nomes de modelo mudam! Use o diagnóstico

Planos grátis trocam modelos com frequência. Para ver **exatamente** o que a sua
conta enxerga (e se o modelo configurado ainda existe), rode:

```bash
curl -X POST https://SEU_PROJECT_REF.supabase.co/functions/v1/gerar-fca \
  -H "Content-Type: application/json" -d '{"acao":"diagnostico"}'
```

A resposta mostra o provedor, o `modeloEmUso`, se ele está na lista
(`modeloEstaNaLista`) e a lista completa de modelos. Se o modelo saiu do ar:

```bash
supabase secrets set IA_MODELO=<nome que aparece na lista>
```

O diagnóstico **não gasta geração** e **não mostra a chave**.

---------------------------------------------------------------------------

## 2. Plano grátis: o que esperar

- Existe um **limite de tokens por minuto**. Por isso o FCA é gerado **só com o
  texto da ocorrência** e as instruções são curtas. Se aparecer "Limite de uso
  da IA atingido", espere cerca de um minuto.
- Os limites e modelos do plano grátis mudam; confira na página do provedor.
- A IA grátis pode escrever pior que uma IA paga. Por isso o FCA é sempre um
  **rascunho para revisar**. As *causas* e as *ações futuras* são **sugestões**
  (a ocorrência não traz essa informação) — confira com atenção.

### Fotos (opcional)

Por padrão as fotos **não** são enviadas (gastam muito do limite grátis). Para
ativar, use um modelo com visão:

```bash
supabase secrets set IA_USAR_FOTOS=true IA_MODELO=<modelo com visão>
```

Se o modelo não aceitar imagens, a função refaz sozinha só com o texto.

---------------------------------------------------------------------------

## 3. Privacidade e segurança — leia

- **A chave nunca vai para o app.** Fica só nos segredos do Supabase.
- **Nomes de pessoas não são enviados** à IA (autor, executor...). Mas o texto
  digitado livremente (sintoma, solução) é enviado como está: se alguém escrever
  um nome ali, ele vai junto.
- O conteúdo das ocorrências **sai da empresa** e vai para o provedor da IA.
  Confira a política de dados do plano que você usa — alguns planos grátis
  permitem que o provedor use o conteúdo enviado.
- **Limite honesto da proteção:** o app não tem login do Supabase, então qualquer
  pessoa que descubra o endereço da função poderia chamá-la e gastar a sua
  cota. Para reduzir o risco:
  - defina `ORIGENS_PERMITIDAS` com o endereço do app, por exemplo  
    `supabase secrets set ORIGENS_PERMITIDAS=https://seu-app.vercel.app`  
    (barra navegadores de outros sites; não impede chamadas feitas por programas);
  - há um limite por minuto por aparelho (`IA_LIMITE_POR_MINUTO`, padrão 10);
  - no plano **grátis** o pior caso é acabar a cota (não gera cobrança). Se um dia
    usar uma IA **paga**, defina um teto de gasto no painel do provedor e peça
    para colocarmos autenticação de verdade na função.

---------------------------------------------------------------------------

## 4. Mudar o estilo do FCA que a IA escreve

Edite só `prompt.ts` (instruções e exemplo). Depois publique de novo:
`supabase functions deploy gerar-fca --no-verify-jwt`.

## 5. Problemas comuns

| Mensagem no app | O que fazer |
|---|---|
| "A função de IA ainda não foi publicada" | Rode o `supabase functions deploy gerar-fca --no-verify-jwt` |
| "Falta a chave da IA" | `supabase secrets set IA_API_KEY=...` |
| "A chave da IA foi recusada" | Chave errada/expirada: gere outra e atualize `IA_API_KEY` |
| "O modelo ... não foi encontrado" | Rode o diagnóstico e atualize `IA_MODELO` |
| "Limite de uso da IA atingido" | Plano grátis: aguarde ~1 minuto |
| "A IA não devolveu o FCA no formato esperado" | Tente de novo, ou troque para um modelo maior (`IA_MODELO`) |
| "A IA demorou mais de ... para responder" | Tente de novo; ou aumente `IA_TIMEOUT_MS` |

## 6. Arquivos desta função

| Arquivo | Responsabilidade |
|---|---|
| `config-ia.ts` | **QUAL IA usar** (provedor, modelo, chave, fotos, limites) |
| `provedores.ts` | Como falar com a IA (formatos OpenAI e Anthropic) e erros em português |
| `prompt.ts` | **O QUE pedimos** à IA (instruções e formato do FCA) |
| `normalizar.ts` | Valida e arruma a resposta da IA |
| `index.ts` | Recebe o pedido, aplica as proteções e junta tudo |
