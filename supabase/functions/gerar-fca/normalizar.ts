// Transforma a resposta da IA (texto) num FCA válido no formato do app.
// IAs menores às vezes: cercam o JSON com ```, escrevem texto antes/depois,
// trocam o nome de um campo ou devolvem lista como texto. Aqui tudo isso é
// absorvido; o que não tiver conserto vira um "problema" que a função usa
// para pedir uma segunda tentativa à IA.

export interface FcaGerado {
  fato: string
  causas: string[]
  acoes_verificacao: string[]
  acao_corretiva: string[]
  acoes_futuras: string[]
  resultado: string
}

const MAX_ITENS = 5
const MAX_ITEM = 400
const MAX_FATO = 700
const MAX_RESULTADO = 500

/** Acha e lê o objeto JSON dentro do texto. Lança erro se não houver. */
export function extrairJson(texto: string): unknown {
  let t = String(texto ?? '').trim()
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim()   // cerca de código
  try {
    return JSON.parse(t)
  } catch {
    const i = t.indexOf('{')
    const f = t.lastIndexOf('}')
    if (i >= 0 && f > i) return JSON.parse(t.slice(i, f + 1))           // texto antes/depois
    throw new Error('a resposta não contém um JSON')
  }
}

const aparar = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1).trimEnd() + '…' : s)

function paraTexto(v: unknown, max: number): string {
  if (Array.isArray(v)) v = v.map(x => String(x ?? '')).join(' ')
  return aparar(String(v ?? '').replace(/\s+/g, ' ').trim(), max)
}

// "- item", "• item", "1. item" → "item"
const semMarcador = (s: string) => s.replace(/^\s*(?:[-•*–]|\d+[.)])\s+/, '').trim()

function paraLista(v: unknown): string[] {
  const bruto = Array.isArray(v) ? v : typeof v === 'string' ? v.split(/\r?\n|;\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])/) : []
  return bruto
    .map(x => semMarcador(String(x ?? '').replace(/\s+/g, ' ')))
    .filter(Boolean)
    .slice(0, MAX_ITENS)
    .map(x => aparar(x, MAX_ITEM))
}

const primeiro = (obj: Record<string, unknown>, chaves: string[]) => {
  for (const k of chaves) if (obj[k] !== undefined && obj[k] !== null) return obj[k]
  return undefined
}

export function validarFca(bruto: unknown): { fca?: FcaGerado; problemas: string[] } {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) {
    return { problemas: ['o JSON não é um objeto'] }
  }
  const o = bruto as Record<string, unknown>
  const fca: FcaGerado = {
    fato: paraTexto(primeiro(o, ['fato', 'fato_observado']), MAX_FATO),
    causas: paraLista(primeiro(o, ['causas', 'possiveis_causas'])),
    acoes_verificacao: paraLista(primeiro(o, ['acoes_verificacao', 'metodo_verificacao', 'metodo_de_verificacao', 'verificacao'])),
    acao_corretiva: paraLista(primeiro(o, ['acao_corretiva', 'acoes_corretivas'])),
    acoes_futuras: paraLista(primeiro(o, ['acoes_futuras', 'acoes_preventivas', 'preventivas'])),
    resultado: paraTexto(primeiro(o, ['resultado']), MAX_RESULTADO),
  }

  const problemas: string[] = []
  if (!fca.fato) problemas.push('o campo "fato" veio vazio')
  const algoMais = fca.causas.length + fca.acoes_verificacao.length + fca.acao_corretiva.length + fca.acoes_futuras.length + (fca.resultado ? 1 : 0)
  if (!algoMais) problemas.push('todos os outros campos vieram vazios')
  return problemas.length ? { problemas } : { fca, problemas }
}
