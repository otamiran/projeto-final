// ════════════════════════════════════════════════════════════════════════════
//  QUAL IA USAR — este é o ÚNICO arquivo que você mexe para escolher a IA.
// ════════════════════════════════════════════════════════════════════════════
//
//  Nada neste arquivo precisa ser editado no dia a dia: a escolha é feita por
//  "segredos" do Supabase (variáveis de ambiente da função), SEM mexer no código:
//
//      supabase secrets set IA_PROVEDOR=groq
//      supabase secrets set IA_API_KEY=gsk_xxxxxxxx
//
//  Para TROCAR de IA no futuro (ex.: de Groq para Gemini), basta trocar os
//  segredos — o app e o resto da função continuam iguais:
//
//      supabase secrets set IA_PROVEDOR=gemini IA_API_KEY=... IA_MODELO=<modelo>
//
//  ┌────────────────────────┬──────────────────────────────────────────────┐
//  │ Segredo                │ Para que serve                               │
//  ├────────────────────────┼──────────────────────────────────────────────┤
//  │ IA_PROVEDOR            │ groq (padrão) | cerebras | gemini |          │
//  │                        │ openrouter | openai | anthropic | personalizado │
//  │ IA_API_KEY             │ a chave da API do provedor (OBRIGATÓRIO)     │
//  │ IA_MODELO              │ nome do modelo. Opcional no Groq/Anthropic;  │
//  │                        │ obrigatório nos demais                       │
//  │ IA_URL_BASE            │ só para "personalizado" ou para trocar o     │
//  │                        │ endereço de um provedor                      │
//  │ IA_USAR_FOTOS          │ true = manda as fotos da ocorrência para a   │
//  │                        │ IA (precisa de modelo com visão). Padrão:    │
//  │                        │ false — fotos gastam muito do limite grátis  │
//  │ IA_MAX_FOTOS           │ máximo de fotos enviadas (padrão 2)          │
//  │ IA_TEMPERATURA         │ 0 a 1 (padrão 0.2). "omitir" não envia       │
//  │ IA_TIMEOUT_MS          │ tempo máximo da chamada (padrão 45000)       │
//  │ IA_LIMITE_POR_MINUTO   │ chamadas por minuto por aparelho (padrão 10) │
//  │ ORIGENS_PERMITIDAS     │ endereços do app autorizados a chamar a      │
//  │                        │ função, separados por vírgula (opcional)     │
//  └────────────────────────┴──────────────────────────────────────────────┘
//
//  Para descobrir os modelos que a sua conta enxerga (nomes mudam com frequência
//  nos planos grátis), use o modo diagnóstico — veja LEIAME.md.
//
//  Os endereços e modelos abaixo são pontos de partida: planos grátis mudam
//  sem aviso. Se um modelo sair do ar, a função devolve um erro claro dizendo
//  para atualizar o IA_MODELO.

export interface PresetIA {
  /** 'openai' = API "chat/completions" (a maioria dos provedores) | 'anthropic' = API própria da Anthropic */
  formato: 'openai' | 'anthropic'
  urlBase: string
  /** '' = não há padrão: é obrigatório definir IA_MODELO */
  modeloPadrao: string
  /** 'json_object' = pede ao provedor para responder em JSON | 'nenhum' = só pelo texto do prompt */
  modoJson: 'json_object' | 'nenhum'
  /** nome do campo de limite de saída (a OpenAI exige max_completion_tokens nos modelos novos) */
  campoMaxTokens: 'max_tokens' | 'max_completion_tokens'
  descricao: string
}

export const PROVEDORES: Record<string, PresetIA> = {
  // ── GRÁTIS (com limites) ─────────────────────────────────────────────────
  groq: {
    formato: 'openai',
    urlBase: 'https://api.groq.com/openai/v1',
    modeloPadrao: 'llama-3.3-70b-versatile',
    modoJson: 'json_object',
    campoMaxTokens: 'max_tokens',
    descricao: 'Groq — plano grátis (chave em console.groq.com). Muito rápido; limite de tokens por minuto.',
  },
  cerebras: {
    formato: 'openai',
    urlBase: 'https://api.cerebras.ai/v1',
    modeloPadrao: '',
    modoJson: 'json_object',
    campoMaxTokens: 'max_tokens',
    descricao: 'Cerebras — plano grátis. Defina IA_MODELO (veja o diagnóstico).',
  },
  gemini: {
    formato: 'openai',
    urlBase: 'https://generativelanguage.googleapis.com/v1beta/openai',
    modeloPadrao: '',
    modoJson: 'json_object',
    campoMaxTokens: 'max_tokens',
    descricao: 'Google Gemini (modo compatível com OpenAI) — plano grátis. Defina IA_MODELO.',
  },
  openrouter: {
    formato: 'openai',
    urlBase: 'https://openrouter.ai/api/v1',
    modeloPadrao: '',
    modoJson: 'nenhum',
    campoMaxTokens: 'max_tokens',
    descricao: 'OpenRouter — vários modelos ":free". Defina IA_MODELO.',
  },
  // ── PAGOS ────────────────────────────────────────────────────────────────
  openai: {
    formato: 'openai',
    urlBase: 'https://api.openai.com/v1',
    modeloPadrao: '',
    modoJson: 'json_object',
    campoMaxTokens: 'max_completion_tokens',
    descricao: 'OpenAI — pago. Defina IA_MODELO.',
  },
  anthropic: {
    formato: 'anthropic',
    urlBase: 'https://api.anthropic.com/v1',
    modeloPadrao: 'claude-sonnet-5-5',
    modoJson: 'nenhum',
    campoMaxTokens: 'max_tokens',
    descricao: 'Anthropic (Claude) — pago. Modelos: claude-sonnet-5-5 (melhor texto) ou claude-haiku-5-5 (mais barato).',
  },
  // ── QUALQUER OUTRA IA com API compatível com OpenAI (Ollama, LM Studio, etc.) ──
  personalizado: {
    formato: 'openai',
    urlBase: '',
    modeloPadrao: '',
    modoJson: 'nenhum',
    campoMaxTokens: 'max_tokens',
    descricao: 'Qualquer API compatível com OpenAI. Defina IA_URL_BASE e IA_MODELO.',
  },
}

// ── Configuração final (preset + segredos) ───────────────────────────────────

export interface ConfigIA {
  provedor: string
  formato: 'openai' | 'anthropic'
  urlBase: string
  modelo: string
  chave: string
  modoJson: 'json_object' | 'nenhum'
  campoMaxTokens: 'max_tokens' | 'max_completion_tokens'
  usarFotos: boolean
  maxFotos: number
  temperatura: number | null   // null = não envia
  maxTokensSaida: number
  timeoutMs: number
  limitePorMinuto: number
  origensPermitidas: string[]
}

/** Erro de configuração com mensagem pronta para mostrar ao usuário */
export class ErroConfig extends Error {}

type LeitorEnv = (nome: string) => string | undefined

function numero(valor: string | undefined, padrao: number, min: number, max: number): number {
  const n = Number(valor)
  return valor !== undefined && valor !== '' && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : padrao
}

/** Lê os segredos e monta a configuração. `env` é injetado para poder testar. */
export function lerConfig(env: LeitorEnv): ConfigIA {
  const provedor = (env('IA_PROVEDOR') || 'groq').trim().toLowerCase()
  const preset = PROVEDORES[provedor]
  if (!preset) {
    throw new ErroConfig(
      `IA_PROVEDOR "${provedor}" não existe. Use um destes: ${Object.keys(PROVEDORES).join(', ')}.`,
    )
  }

  const chave = (env('IA_API_KEY') || '').trim()
  if (!chave) {
    throw new ErroConfig('Falta a chave da IA. No Supabase: supabase secrets set IA_API_KEY=<sua chave>')
  }

  const urlBase = (env('IA_URL_BASE') || preset.urlBase).trim().replace(/\/+$/, '')
  if (!urlBase) {
    throw new ErroConfig('Defina o endereço da IA: supabase secrets set IA_URL_BASE=https://...')
  }

  const modelo = (env('IA_MODELO') || preset.modeloPadrao).trim()
  if (!modelo) {
    throw new ErroConfig(
      `Defina o modelo da IA "${provedor}": supabase secrets set IA_MODELO=<nome do modelo>. ` +
      'Para ver os nomes disponíveis, use o modo diagnóstico (LEIAME.md).',
    )
  }

  const temp = (env('IA_TEMPERATURA') || '').trim().toLowerCase()
  return {
    provedor,
    formato: preset.formato,
    urlBase,
    modelo,
    chave,
    modoJson: preset.modoJson,
    campoMaxTokens: preset.campoMaxTokens,
    usarFotos: (env('IA_USAR_FOTOS') || '').trim().toLowerCase() === 'true',
    maxFotos: Math.round(numero(env('IA_MAX_FOTOS'), 2, 1, 5)),
    temperatura: temp === 'omitir' ? null : numero(env('IA_TEMPERATURA'), 0.2, 0, 1),
    maxTokensSaida: Math.round(numero(env('IA_MAX_TOKENS_SAIDA'), 900, 200, 4000)),
    timeoutMs: Math.round(numero(env('IA_TIMEOUT_MS'), 45000, 5000, 120000)),
    limitePorMinuto: Math.round(numero(env('IA_LIMITE_POR_MINUTO'), 10, 1, 120)),
    origensPermitidas: (env('ORIGENS_PERMITIDAS') || '').split(',').map(s => s.trim()).filter(Boolean),
  }
}
