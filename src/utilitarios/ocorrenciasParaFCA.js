// Ocorrências abertas → pedido para a IA → rascunho de FCA.
//
// "Ocorrência aberta" = ocorrência dentro de um relatório que ainda está em
// aberto (a lista `abertos` do app). Cada uma é identificada por
// `relatorioId:indice` — o mesmo vínculo que o FCA guarda em
// `ocorrencia_origem` (relatorio_id + indice).

const ehOcorrencia = item => item && (item.tipo === 'ocorrencia' || item.tipo === 'occ')

// Lista plana das ocorrências abertas, mais recentes primeiro.
// `jaTemFca` = já existe um FCA ligado a essa ocorrência.
export function listarOcorrenciasAbertas(abertos, fcas = []) {
  const comFca = new Set(
    (fcas || [])
      .filter(f => f?.ocorrencia_origem)
      .map(f => `${f.ocorrencia_origem.relatorio_id}:${f.ocorrencia_origem.indice}`)
  )

  const lista = []
  for (const relatorio of abertos || []) {
    ;(relatorio?.itens || []).forEach((item, indice) => {
      if (!ehOcorrencia(item)) return
      const chave = `${relatorio.id}:${indice}`
      lista.push({
        chave,
        relatorioId: relatorio.id,
        indice,
        item,
        setor: relatorio.setor || '',
        turno: relatorio.turno || '',
        data: relatorio.data || '',
        equipamento: item.equipamento || item.equip || '',
        sintoma: item.sintoma || '',
        jaTemFca: comFca.has(chave),
      })
    })
  }
  return lista.sort((a, b) => String(b.data).localeCompare(String(a.data)) || b.indice - a.indice)
}

// O que vai para a IA: só os campos de conteúdo da ocorrência. NÃO vão nomes de
// pessoas (autor, executor...) — lista branca, não lista negra.
export function ocorrenciaParaIA(o) {
  const it = o.item || {}
  return {
    equipamento: o.equipamento,
    setor: o.setor,
    turno: o.turno,
    data: o.data,
    sintoma: it.sintoma || '',
    modo: it.modo || '',
    impacto: it.impacto || '',
    intervencao: it.intervencao || it.tipo_int || '',
    horario_inicio: it.horario_inicio || '',
    horario_fim: it.horario_fim || '',
    duracao_h: Number(it.duracao_h) || 0,
    duracao_m: Number(it.duracao_m) || 0,
    solucao: it.solucao || '',
    fotos: (it.fotos || []).filter(f => f?.url).map(f => ({ url: f.url, legenda: f.legenda || '' })),
  }
}

// Rascunho que abre no formulário do FCA: texto da IA + vínculo com a ocorrência
// (mesmo formato do FCA automático, para a ocorrência aparecer ao lado).
export function montarRascunho(o, fcaIA) {
  return {
    equipamento: o.equipamento || '',
    fato: fcaIA.fato || '',
    causas: fcaIA.causas || [],
    acoes_verificacao: fcaIA.acoes_verificacao || [],
    acao_corretiva: fcaIA.acao_corretiva || [],
    acoes_futuras: fcaIA.acoes_futuras || [],
    resultado: fcaIA.resultado || '',
    ocorrencia_origem: {
      relatorio_id: o.relatorioId,
      indice: o.indice,
      setor: o.setor,
      turno: o.turno,
      data: o.data,
      ...o.item,
      equipamento: o.equipamento,   // garante o nome mesmo em ocorrências antigas (campo `equip`)
    },
  }
}
