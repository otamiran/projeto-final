// Edge Function: gerar-fca
//
// Recebe UMA ocorrência do app, pede a uma IA que redija o FCA no formato do
// app (fato, causas, método de verificação, ação corretiva, ações futuras e
// resultado) e devolve o rascunho. O app mostra o rascunho num formulário para
// a pessoa revisar — nada é salvo automaticamente.
//
// A chave da IA fica AQUI (segredo do Supabase), nunca no app.
//
// Arquivos desta função (cada um com uma responsabilidade):
//   config-ia.ts   QUAL IA usar (provedor, modelo, chave...) — único a mexer p/ trocar de IA
//   provedores.ts  como "falar" com a IA (formatos OpenAI e Anthropic) e erros em português
//   prompt.ts      O QUE pedimos à IA (instruções e formato do FCA)
//   normalizar.ts  valida/arruma a resposta da IA
//   index.ts       este arquivo: recebe o pedido, aplica proteções, junta tudo
//
// Passo a passo de publicação: LEIAME.md (nesta mesma pasta).

import { lerConfig, ErroConfig, PROVEDORES, type ConfigIA } from './config-ia.ts'
import { chamarIA, listarModelos, ErroIA } from './provedores.ts'
import { montarMensagens, type Ocorrencia } from './prompt.ts'
import { extrairJson, validarFca, type FcaGerado } from './normalizar.ts'

const MAX_BYTES = 60_000
// Dados de PESSOAS nunca vão para a IA (defesa extra — o app também não envia)
const CAMPOS_COM_NOMES = ['autor', 'executor', 'criado_por', 'tecnico', 'responsavel', 'operador']

// ── Limite de chamadas por minuto (por aparelho/IP) ──────────────────────────
// Fica na memória da instância: é um freio contra clique repetido e abuso
// simples, não uma proteção forte (veja "Segurança" no LEIAME.md).
const janelas = new Map<string, number[]>()
function dentroDoLimite(chave: string, limite: number): boolean {
  const agora = Date.now()
  const recentes = (janelas.get(chave) ?? []).filter(t => agora - t < 60_000)
  if (recentes.length >= limite) { janelas.set(chave, recentes); return false }
  recentes.push(agora)
  janelas.set(chave, recentes)
  if (janelas.size > 5000) janelas.clear()   // evita crescer sem fim
  return true
}

function cabecalhos(req: Request, cfg: ConfigIA | null): Record<string, string> {
  const origem = req.headers.get('origin') || ''
  const permitida = !cfg?.origensPermitidas.length || cfg.origensPermitidas.includes(origem)
  return {
    'Access-Control-Allow-Origin': permitida && origem ? origem : cfg?.origensPermitidas.length ? 'null' : '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
    'Content-Type': 'application/json; charset=utf-8',
  }
}

const json = (corpo: unknown, status: number, h: Record<string, string>) =>
  new Response(JSON.stringify(corpo), { status, headers: h })

function limparOcorrencia(bruta: Record<string, unknown>): Ocorrencia {
  const oc: Ocorrencia = {}
  for (const [k, v] of Object.entries(bruta)) {
    if (CAMPOS_COM_NOMES.includes(k)) continue
    if (typeof v === 'string') oc[k] = v.slice(0, 2000)
    else if (typeof v === 'number') oc[k] = v
    else if (k === 'fotos' && Array.isArray(v)) {
      oc.fotos = v.slice(0, 10).map(f => ({ url: String((f as { url?: unknown })?.url ?? ''), legenda: String((f as { legenda?: unknown })?.legenda ?? '').slice(0, 200) }))
    }
  }
  return oc
}

function urlsDasFotos(oc: Ocorrencia, max: number): string[] {
  const fotos = Array.isArray(oc.fotos) ? (oc.fotos as Array<{ url?: string }>) : []
  return fotos.map(f => String(f?.url ?? '')).filter(u => /^https:\/\//i.test(u)).slice(0, max)
}

interface Resultado {
  fca: FcaGerado
  tentativas: number
  fotosEnviadas: number
  fotosIgnoradas: boolean
  tokens: { entrada: number; saida: number }
}

async function gerar(cfg: ConfigIA, oc: Ocorrencia): Promise<Resultado> {
  let fotos = cfg.usarFotos ? urlsDasFotos(oc, cfg.maxFotos) : []
  let fotosIgnoradas = false
  let correcao: string | undefined
  const tokens = { entrada: 0, saida: 0 }
  let tentativas = 0

  while (tentativas < 2) {
    let resposta
    try {
      resposta = await chamarIA(cfg, montarMensagens(oc, fotos, correcao), { json: true })
    } catch (e) {
      // Modelo sem suporte a imagem recusa o pedido (400): refaz só com texto
      if (e instanceof ErroIA && e.codigo === 'pedido' && fotos.length > 0) {
        fotos = []
        fotosIgnoradas = true
        continue
      }
      throw e
    }
    tentativas++
    tokens.entrada += resposta.tokens.entrada ?? 0
    tokens.saida += resposta.tokens.saida ?? 0

    try {
      const { fca, problemas } = validarFca(extrairJson(resposta.texto))
      if (fca) return { fca, tentativas, fotosEnviadas: fotos.length, fotosIgnoradas, tokens }
      correcao = problemas.join('; ')
    } catch (e) {
      correcao = (e as Error).message
    }
  }
  throw new ErroIA(
    'A IA não devolveu o FCA no formato esperado, mesmo após uma nova tentativa. ' +
    'Tente de novo ou escolha outro modelo (segredo IA_MODELO).',
    'resposta_invalida', 502,
  )
}

type LeitorEnv = (nome: string) => string | undefined

/** Trata um pedido. Separado do Deno.serve para poder ser testado. */
export async function tratar(req: Request, env: LeitorEnv): Promise<Response> {
  let cfg: ConfigIA | null = null
  try { cfg = lerConfig(env) } catch (e) {
    const h = cabecalhos(req, null)
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h })
    if (e instanceof ErroConfig) return json({ erro: e.message, codigo: 'configuracao' }, 500, h)
    throw e
  }
  const h = cabecalhos(req, cfg)

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: h })
  if (req.method !== 'POST') return json({ erro: 'Use POST.', codigo: 'metodo' }, 405, h)

  // Só os endereços do app podem chamar (se ORIGENS_PERMITIDAS estiver definido)
  if (cfg.origensPermitidas.length && !cfg.origensPermitidas.includes(req.headers.get('origin') || '')) {
    return json({ erro: 'Origem não autorizada.', codigo: 'origem' }, 403, h)
  }

  const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim()
  if (!dentroDoLimite(ip, cfg.limitePorMinuto)) {
    return json({ erro: 'Muitos pedidos em pouco tempo. Aguarde um minuto e tente de novo.', codigo: 'limite_local' }, 429, h)
  }

  const texto = await req.text()
  if (texto.length > MAX_BYTES) return json({ erro: 'Pedido grande demais.', codigo: 'tamanho' }, 413, h)
  let corpo: Record<string, unknown>
  try { corpo = JSON.parse(texto) } catch { return json({ erro: 'Pedido inválido (JSON).', codigo: 'pedido' }, 400, h) }

  try {
    // ── Modo diagnóstico: mostra a configuração (sem a chave) e os modelos disponíveis ──
    if (corpo.acao === 'diagnostico') {
      let modelos: string[] = []
      let erroModelos: string | null = null
      try { modelos = await listarModelos(cfg) } catch (e) { erroModelos = (e as Error).message }
      return json({
        provedor: cfg.provedor,
        descricao: PROVEDORES[cfg.provedor]?.descricao,
        formato: cfg.formato,
        urlBase: cfg.urlBase,
        modeloEmUso: cfg.modelo,
        modeloEstaNaLista: modelos.length ? modelos.includes(cfg.modelo) : null,
        usarFotos: cfg.usarFotos,
        maxFotos: cfg.maxFotos,
        origensPermitidas: cfg.origensPermitidas,
        modelos,
        erroModelos,
      }, 200, h)
    }

    // ── Gerar o FCA ──
    const bruta = corpo.ocorrencia
    if (!bruta || typeof bruta !== 'object' || Array.isArray(bruta)) {
      return json({ erro: 'Envie a ocorrência em "ocorrencia".', codigo: 'pedido' }, 400, h)
    }
    const oc = limparOcorrencia(bruta as Record<string, unknown>)
    const temConteudo = ['equipamento', 'equip', 'sintoma', 'solucao'].some(k => String(oc[k] ?? '').trim())
    if (!temConteudo) {
      return json({ erro: 'A ocorrência está sem equipamento, sintoma e solução — não há o que a IA escrever.', codigo: 'ocorrencia_vazia' }, 422, h)
    }

    const inicio = Date.now()
    const r = await gerar(cfg, oc)
    return json({
      fca: r.fca,
      meta: {
        provedor: cfg.provedor, modelo: cfg.modelo, ms: Date.now() - inicio,
        tentativas: r.tentativas, fotosEnviadas: r.fotosEnviadas, fotosIgnoradas: r.fotosIgnoradas, tokens: r.tokens,
      },
    }, 200, h)
  } catch (e) {
    if (e instanceof ErroIA) return json({ erro: e.message, codigo: e.codigo }, e.status, h)
    console.error('gerar-fca:', e)
    return json({ erro: 'Erro inesperado ao gerar o FCA.', codigo: 'interno' }, 500, h)
  }
}

// Só registra o servidor quando roda no Supabase (no teste é importado como módulo)
// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno
if (D?.serve) D.serve((req: Request) => tratar(req, (n: string) => D.env.get(n)))
