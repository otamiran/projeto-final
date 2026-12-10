// Conversa com a IA — SÓ isso. Aqui não existe nada de FCA: este arquivo sabe
// "falar" com os dois tipos de API (formato OpenAI e formato Anthropic) e
// traduz os erros para mensagens em português. Quem decide QUAL IA usar é o
// config-ia.ts.

import type { ConfigIA } from './config-ia.ts'

export interface Parte {
  tipo: 'texto' | 'imagem'
  texto?: string
  url?: string
}
export interface Mensagem {
  papel: 'sistema' | 'usuario'
  partes: Parte[]
}
export interface RespostaIA {
  texto: string
  tokens: { entrada?: number; saida?: number }
}

/** Erro da IA com mensagem pronta para o usuário. `codigo` ajuda o app a reagir. */
export class ErroIA extends Error {
  codigo: string
  status: number
  constructor(mensagem: string, codigo: string, status = 502) {
    super(mensagem)
    this.codigo = codigo
    this.status = status
  }
}

const cortar = (s: string, n = 300) => (s.length > n ? s.slice(0, n) + '…' : s)

// Pede ao provedor com limite de tempo
async function pedir(cfg: ConfigIA, url: string, init: RequestInit): Promise<Response> {
  const controle = new AbortController()
  const timer = setTimeout(() => controle.abort(), cfg.timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controle.signal })
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') {
      throw new ErroIA(`A IA demorou mais de ${Math.round(cfg.timeoutMs / 1000)} s para responder. Tente de novo.`, 'tempo', 504)
    }
    throw new ErroIA(`Não foi possível falar com a IA (${cfg.provedor}): ${cortar(String((e as Error)?.message || e), 120)}`, 'rede', 502)
  } finally {
    clearTimeout(timer)
  }
}

// Mensagem do provedor dentro do corpo do erro (formatos variam)
async function detalheDoErro(resp: Response): Promise<string> {
  try {
    const texto = await resp.text()
    try {
      const j = JSON.parse(texto)
      const m = j?.error?.message ?? j?.message ?? j?.error ?? texto
      return cortar(typeof m === 'string' ? m : JSON.stringify(m))
    } catch {
      return cortar(texto)
    }
  } catch {
    return ''
  }
}

async function traduzirErro(cfg: ConfigIA, resp: Response): Promise<ErroIA> {
  const detalhe = await detalheDoErro(resp)
  const sufixo = detalhe ? ` (${detalhe})` : ''
  switch (resp.status) {
    case 401:
    case 403:
      return new ErroIA(`A chave da IA (${cfg.provedor}) foi recusada. Confira o segredo IA_API_KEY.${sufixo}`, 'chave', 502)
    case 404:
      return new ErroIA(
        `O modelo "${cfg.modelo}" não foi encontrado em ${cfg.provedor}. Atualize o segredo IA_MODELO ` +
        `(o modo diagnóstico lista os nomes disponíveis).${sufixo}`, 'modelo', 502)
    case 413:
      return new ErroIA(`O pedido ficou grande demais para a IA.${sufixo}`, 'tamanho', 502)
    case 429: {
      const espera = Number(resp.headers.get('retry-after'))
      const quando = Number.isFinite(espera) && espera > 0 ? ` Tente de novo em ${Math.ceil(espera)} s.` : ' Aguarde um minuto e tente de novo.'
      return new ErroIA(`Limite de uso da IA (${cfg.provedor}) atingido — comum no plano grátis.${quando}${sufixo}`, 'limite', 429)
    }
    case 400:
      return new ErroIA(`A IA recusou o pedido.${sufixo}`, 'pedido', 502)
    default:
      return new ErroIA(`A IA (${cfg.provedor}) está indisponível agora (erro ${resp.status}). Tente de novo.${sufixo}`, 'indisponivel', 502)
  }
}

// ── Formato OpenAI (Groq, Cerebras, Gemini, OpenRouter, OpenAI, Ollama...) ───

function paraOpenAI(m: Mensagem) {
  const papel = m.papel === 'sistema' ? 'system' : 'user'
  const temImagem = m.partes.some(p => p.tipo === 'imagem')
  if (!temImagem) return { role: papel, content: m.partes.map(p => p.texto ?? '').join('\n') }
  return {
    role: papel,
    content: m.partes.map(p =>
      p.tipo === 'imagem'
        ? { type: 'image_url', image_url: { url: p.url } }
        : { type: 'text', text: p.texto ?? '' }),
  }
}

async function chamarOpenAI(cfg: ConfigIA, mensagens: Mensagem[], json: boolean): Promise<RespostaIA> {
  const corpo: Record<string, unknown> = {
    model: cfg.modelo,
    messages: mensagens.map(paraOpenAI),
    [cfg.campoMaxTokens]: cfg.maxTokensSaida,
  }
  if (cfg.temperatura !== null) corpo.temperature = cfg.temperatura
  if (json && cfg.modoJson === 'json_object') corpo.response_format = { type: 'json_object' }

  const resp = await pedir(cfg, `${cfg.urlBase}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.chave}` },
    body: JSON.stringify(corpo),
  })
  if (!resp.ok) throw await traduzirErro(cfg, resp)

  const dados = await resp.json().catch(() => null)
  const texto = dados?.choices?.[0]?.message?.content
  if (typeof texto !== 'string' || !texto.trim()) {
    throw new ErroIA('A IA respondeu em branco. Tente de novo.', 'vazia', 502)
  }
  return { texto, tokens: { entrada: dados?.usage?.prompt_tokens, saida: dados?.usage?.completion_tokens } }
}

// ── Formato Anthropic ────────────────────────────────────────────────────────

async function chamarAnthropic(cfg: ConfigIA, mensagens: Mensagem[]): Promise<RespostaIA> {
  const sistema = mensagens.filter(m => m.papel === 'sistema').flatMap(m => m.partes).map(p => p.texto ?? '').join('\n')
  const conversa = mensagens.filter(m => m.papel === 'usuario').map(m => ({
    role: 'user',
    content: m.partes.map(p =>
      p.tipo === 'imagem'
        ? { type: 'image', source: { type: 'url', url: p.url } }
        : { type: 'text', text: p.texto ?? '' }),
  }))
  const corpo: Record<string, unknown> = { model: cfg.modelo, max_tokens: cfg.maxTokensSaida, system: sistema, messages: conversa }
  if (cfg.temperatura !== null) corpo.temperature = cfg.temperatura

  const resp = await pedir(cfg, `${cfg.urlBase}/messages`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-api-key': cfg.chave, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify(corpo),
  })
  if (!resp.ok) throw await traduzirErro(cfg, resp)

  const dados = await resp.json().catch(() => null)
  const texto = (dados?.content ?? []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('\n')
  if (!texto.trim()) throw new ErroIA('A IA respondeu em branco. Tente de novo.', 'vazia', 502)
  return { texto, tokens: { entrada: dados?.usage?.input_tokens, saida: dados?.usage?.output_tokens } }
}

// ── Público ──────────────────────────────────────────────────────────────────

/** Envia as mensagens à IA configurada e devolve o texto da resposta. */
export function chamarIA(cfg: ConfigIA, mensagens: Mensagem[], opcoes: { json: boolean }): Promise<RespostaIA> {
  return cfg.formato === 'anthropic' ? chamarAnthropic(cfg, mensagens) : chamarOpenAI(cfg, mensagens, opcoes.json)
}

/** Lista os modelos que a chave enxerga (para o modo diagnóstico). */
export async function listarModelos(cfg: ConfigIA): Promise<string[]> {
  const headers: Record<string, string> = cfg.formato === 'anthropic'
    ? { 'x-api-key': cfg.chave, 'anthropic-version': '2023-06-01' }
    : { Authorization: `Bearer ${cfg.chave}` }
  const resp = await pedir(cfg, `${cfg.urlBase}/models`, { method: 'GET', headers })
  if (!resp.ok) throw await traduzirErro(cfg, resp)
  const dados = await resp.json().catch(() => null)
  const lista = (dados?.data ?? dados?.models ?? []) as Array<{ id?: string; name?: string }>
  return lista.map(m => m.id ?? m.name ?? '').filter(Boolean).sort()
}
