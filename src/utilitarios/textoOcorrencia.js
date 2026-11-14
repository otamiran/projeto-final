// Texto de WhatsApp de UMA ocorrência, no mesmo formato em que ela aparece ao
// lado do FCA (painel "Ocorrência de origem"): título, quem lançou, sintoma,
// falha & impacto, solução, executor e fotos. O estilo (emojis + *negrito*)
// segue o texto do FCA em CardFCA.jsx.
//
// `ocorrencia` é o mesmo objeto usado em VisualizarOcorrencia.jsx
// (fca.ocorrencia_origem).

function formatarDuracao(h, m) {
  const hNum = Number(h) || 0
  const mNum = Number(m) || 0
  if (!hNum && !mNum) return null
  return [hNum ? `${hNum}h` : '', mNum ? `${mNum}min` : ''].filter(Boolean).join(' ')
}

// incluirFotos: as fotos vão como LINKS (o WhatsApp não anexa imagem via texto);
// quem receber toca no link para abrir a foto.
export function gerarTextoOcorrencia(ocorrencia, { incluirFotos = true } = {}) {
  if (!ocorrencia) return ''

  const dataRelatorio = ocorrencia.data
    ? new Date(ocorrencia.data + 'T12:00').toLocaleDateString('pt-BR')
    : null
  const duracao = formatarDuracao(ocorrencia.duracao_h, ocorrencia.duracao_m)
  const horario = (ocorrencia.horario_inicio || ocorrencia.horario_fim)
    ? `${ocorrencia.horario_inicio || '?'} → ${ocorrencia.horario_fim || '?'}${duracao ? ` (${duracao})` : ''}`
    : null

  const equipamento = ocorrencia.equipamento || ocorrencia.equip
  const intervencao = ocorrencia.intervencao || ocorrencia.tipo_int
  const executor = ocorrencia.executor

  const linhas = []
  linhas.push(`🔧 *Ocorrência${equipamento ? ` – ${equipamento}` : ''}*`)

  const meta = [
    `lançada por ${ocorrencia.autor || '—'}`,
    dataRelatorio,
    ocorrencia.turno,
    ocorrencia.setor,
  ].filter(Boolean).join(' · ')
  linhas.push(`_${meta}_`)
  linhas.push('')

  if (ocorrencia.sintoma) {
    linhas.push('📝 *SINTOMA OBSERVADO*')
    linhas.push(ocorrencia.sintoma)
    linhas.push('')
  }

  const falha = [
    ocorrencia.modo && `• Modo de falha: ${ocorrencia.modo}`,
    ocorrencia.impacto && `• Impacto: ${ocorrencia.impacto}`,
    intervencao && `• Intervenção: ${intervencao}`,
    horario && `• Horário: ${horario}`,
  ].filter(Boolean)
  if (falha.length) {
    linhas.push('⚠️ *FALHA & IMPACTO*')
    linhas.push(...falha)
    linhas.push('')
  }

  if (ocorrencia.solucao) {
    linhas.push('✅ *DESCRIÇÃO DA SOLUÇÃO*')
    linhas.push(ocorrencia.solucao)
    linhas.push('')
  }

  if (executor) {
    linhas.push(`👷 *Executor:* ${executor}`)
    linhas.push('')
  }

  const fotos = incluirFotos
    ? (ocorrencia.fotos || []).filter(f => f && /^https?:\/\//i.test(f.url || ''))
    : []
  if (fotos.length) {
    linhas.push(`📷 *FOTOS (${fotos.length})*`)
    fotos.forEach((f, i) => {
      linhas.push(f.legenda ? `${i + 1}. ${f.legenda}` : `${i + 1}.`)
      linhas.push(f.url)
    })
    linhas.push('')
  }

  // remove linhas em branco sobrando no fim
  while (linhas.length && linhas[linhas.length - 1] === '') linhas.pop()
  return linhas.join('\n')
}
