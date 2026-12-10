// O QUE pedimos à IA — instruções e formato do FCA. Para mudar o estilo dos
// FCAs gerados (mais curtos, mais técnicos, outro tom...), edite SÓ este arquivo.
//
// Está escrito de forma compacta de propósito: nos planos grátis o limite é de
// tokens por minuto, e instruções menores sobram para a ocorrência.

import type { Mensagem } from './provedores.ts'

export type Ocorrencia = Record<string, unknown>

export const PROMPT_SISTEMA = `Você é um engenheiro de manutenção industrial e redige FCA (Fato, Causa e Ação) em português do Brasil, a partir dos dados de UMA ocorrência registrada pelo turno.

Responda SOMENTE com um objeto JSON, sem texto antes ou depois, sem markdown, neste formato exato:
{
  "fato": "texto",
  "causas": ["texto"],
  "acoes_verificacao": ["texto"],
  "acao_corretiva": ["texto"],
  "acoes_futuras": ["texto"],
  "resultado": "texto"
}

O que vai em cada campo:
- fato: 1 a 3 frases objetivas: o que aconteceu, em qual equipamento, impacto na produção e duração (se informados).
- causas: possíveis causas, deduzidas do sintoma, do modo de falha e da solução. Escreva como hipótese ("Possível...", "Provável..."), a não ser que a própria solução registrada confirme a causa.
- acoes_verificacao: MÉTODO DE VERIFICAÇÃO — como o problema foi verificado/diagnosticado (inspeções, medições, testes), com base no que foi registrado.
- acao_corretiva: o que foi feito para corrigir, no passado ("Realizada a limpeza...", "Substituído o...").
- acoes_futuras: 1 a 3 ações preventivas ligadas à causa, no infinitivo ("Incluir...", "Inspecionar...").
- resultado: como o equipamento ficou após a ação (liberado, funcionando, horário de liberação se informado).

Regras:
- Use SOMENTE o que está na ocorrência. NÃO invente números, peças, medidas, nomes, horários ou testes que não foram informados.
- Se a ocorrência não trouxer informação para um campo, devolva "" (texto) ou [] (lista). Campo vazio é melhor que informação inventada. Exceção: "causas" e "acoes_futuras" podem ser hipóteses/sugestões coerentes com os dados.
- Não cite nomes de pessoas. Sem emojis.
- Frases curtas e claras, linguagem técnica simples. No máximo 4 itens por lista, cada item com até 200 caracteres.

EXEMPLO
Ocorrência: Equipamento: Bambury | Sintoma: comporta de descarga não completa fechamento | Modo de falha: Operacional | Impacto: Parada total | Intervenção: Corretiva | Horário: 15:54 às 16:14 (20 min) | Solução: Realizado limpeza de resquícios de massa presos na comporta.
Resposta: {"fato":"A comporta de descarga do Bambury não completava o fechamento, causando parada total do equipamento por 20 minutos.","causas":["Possível acúmulo de massa nas guias e na vedação da comporta."],"acoes_verificacao":["Inspeção visual da comporta e da região de vedação."],"acao_corretiva":["Realizada a limpeza dos resquícios de massa presos na comporta."],"acoes_futuras":["Incluir a limpeza da comporta na rotina de inspeção do turno."],"resultado":"Comporta fechando completamente; equipamento liberado para operação às 16:14."}`

const texto = (v: unknown): string => (v === null || v === undefined ? '' : String(v).replace(/\s+/g, ' ').trim())

/** Descreve a ocorrência em linhas curtas. Nomes de pessoas NÃO entram. */
export function descreverOcorrencia(oc: Ocorrencia): string {
  const duracaoH = Number(oc.duracao_h) || 0
  const duracaoM = Number(oc.duracao_m) || 0
  const duracao = duracaoH || duracaoM
    ? ` (${[duracaoH ? `${duracaoH} h` : '', duracaoM ? `${duracaoM} min` : ''].filter(Boolean).join(' ')})`
    : ''
  const inicio = texto(oc.horario_inicio)
  const fim = texto(oc.horario_fim)
  const horario = inicio || fim ? `${inicio || '?'} às ${fim || '?'}${duracao}` : ''
  const legendas = Array.isArray(oc.fotos)
    ? (oc.fotos as Array<{ legenda?: unknown }>).map(f => texto(f?.legenda)).filter(Boolean).join('; ')
    : ''

  const linhas: Array<[string, string]> = [
    ['Equipamento', texto(oc.equipamento ?? oc.equip)],
    ['Setor', texto(oc.setor)],
    ['Turno', texto(oc.turno)],
    ['Data', texto(oc.data)],
    ['Sintoma', texto(oc.sintoma)],
    ['Modo de falha', texto(oc.modo)],
    ['Impacto', texto(oc.impacto)],
    ['Intervenção', texto(oc.intervencao ?? oc.tipo_int)],
    ['Horário', horario],
    ['Solução', texto(oc.solucao)],
    ['Legendas das fotos', legendas],
  ]
  return linhas.filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join('\n')
}

/** Monta a conversa. `fotos` = endereços de imagens (vazio se não for enviar). */
export function montarMensagens(oc: Ocorrencia, fotos: string[], correcao?: string): Mensagem[] {
  const pedido = `Gere o FCA em JSON desta ocorrência:\n\n${descreverOcorrencia(oc)}` +
    (fotos.length ? '\n\n(As fotos da ocorrência seguem anexas.)' : '') +
    (correcao ? `\n\nATENÇÃO: sua resposta anterior não serviu (${correcao}). Responda de novo SOMENTE com o JSON no formato pedido.` : '')
  return [
    { papel: 'sistema', partes: [{ tipo: 'texto', texto: PROMPT_SISTEMA }] },
    {
      papel: 'usuario',
      partes: [
        { tipo: 'texto', texto: pedido },
        ...fotos.map(url => ({ tipo: 'imagem' as const, url })),
      ],
    },
  ]
}
