// Exibe um FCA completo no formato estruturado
// Usado na tela de manutenção e de produção

import { useState } from 'react'
import ModalImagemCompartilhar from './ModalImagemCompartilhar'

// Gera o texto formatado para envio pelo WhatsApp
function gerarTextoFCA(fca) {
  const linhas = []
  linhas.push(`🔧 *FCA – ${fca.equipamento}*`)
  // Sem o nome de quem preencheu o FCA — só a data
  if (fca.criado_em) linhas.push(`_${new Date(fca.criado_em).toLocaleDateString('pt-BR')}_`)
  linhas.push('')

  if (fca.fato) {
    linhas.push('📌 *1. FATO OBSERVADO*')
    linhas.push(fca.fato)
    linhas.push('')
  }
  if (fca.causas?.length) {
    linhas.push('⚠️ *2. POSSÍVEIS CAUSAS*')
    fca.causas.forEach(i => linhas.push(`• ${i}`))
    linhas.push('')
  }
  if (fca.acoes_verificacao?.length) {
    linhas.push('🔎 *3. MÉTODO DE VERIFICAÇÃO*')
    fca.acoes_verificacao.forEach(i => linhas.push(`• ${i}`))
    linhas.push('')
  }
  if (fca.acao_corretiva?.length) {
    linhas.push('🛠️ *4. AÇÃO CORRETIVA*')
    fca.acao_corretiva.forEach(i => linhas.push(`• ${i}`))
    linhas.push('')
  }
  if (fca.acoes_futuras?.length) {
    linhas.push('📅 *5. AÇÕES FUTURAS / PREVENTIVAS*')
    fca.acoes_futuras.forEach(i => linhas.push(`• ${i}`))
    linhas.push('')
  }
  if (fca.resultado) {
    linhas.push('✅ *6. RESULTADO*')
    linhas.push(fca.resultado)
    linhas.push('')
  }
  if (fca.validacao_tipo) {
    const val = fca.validacao_tipo === 'aprovado' ? '✅ APROVADO' : '❌ REPROVADO'
    linhas.push(`🏭 *Validação Produção:* ${val} por ${fca.validacao_autor}`)
  }
  return linhas.join('\n')
}

// Badge de validação (aprovado / reprovado)
function BadgeValidacao({ tipo, autor, em }) {
  if (!tipo) return null
  const aprovado = tipo === 'aprovado'
  const data = em
    ? new Date(em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : ''
  return (
    <div className={`fca-badge-validacao ${aprovado ? 'fca-aprovado' : 'fca-reprovado'}`}>
      {aprovado ? '✅ Aprovado' : '❌ Reprovado'} por <strong>{autor}</strong>
      {data && <span className="fca-val-data"> · {data}</span>}
    </div>
  )
}

// Seção com lista de tópicos
function SecaoLista({ icone, titulo, itens }) {
  if (!itens || itens.length === 0) return null
  return (
    <div className="fca-secao">
      <div className="fca-secao-header"><span>{icone}</span><span>{titulo}</span></div>
      <ul className="fca-lista">
        {itens.map((item, i) => <li key={i}>{item}</li>)}
      </ul>
    </div>
  )
}

// Fotos anexadas ao FCA (toque para abrir em tamanho grande)
function SecaoFotos({ fotos }) {
  const lista = (fotos || []).filter(f => f?.url)
  if (lista.length === 0) return null
  return (
    <div className="fca-secao">
      <div className="fca-secao-header"><span>📷</span><span>FOTOS</span></div>
      <div className="ocorrencia-origem-fotos">
        {lista.map((f, i) => (
          <a key={i} href={f.url} target="_blank" rel="noreferrer" title={f.legenda || ''}>
            <img src={f.url} alt={f.legenda || `foto ${i + 1} do FCA`} />
          </a>
        ))}
      </div>
    </div>
  )
}

// Seção com texto simples
function SecaoTexto({ icone, titulo, texto }) {
  if (!texto) return null
  return (
    <div className="fca-secao">
      <div className="fca-secao-header"><span>{icone}</span><span>{titulo}</span></div>
      <p className="fca-texto">{texto}</p>
    </div>
  )
}

export default function CardFCA({ fca, podeEditar, podeValidar, aoEditar, aoExcluir, aoValidar, autor, mostrarAviso }) {
  const data = fca.criado_em
    ? new Date(fca.criado_em).toLocaleDateString('pt-BR')
    : '—'

  const [gerandoImagem, setGerandoImagem] = useState(false)
  const [arquivosImagem, setArquivosImagem] = useState(null) // prévia (plano B)

  // Compartilha o FCA como IMAGEM (em vez de texto). No celular abre direto o
  // menu de compartilhar — o WhatsApp aparece na lista, já com a imagem anexada.
  // Onde isso não é possível (computador) ou se o navegador exigir um novo
  // toque, mostra a prévia com os botões Compartilhar / Baixar / Copiar.

  function montarLegendaWhatsApp(fca) {
  const equipamento = String(fca?.equipamento || '').trim()
  const dataFormatada = fca?.criado_em
    ? new Date(fca.criado_em).toLocaleDateString('pt-BR')
    : ''
  const sintoma = String(fca?.fato || '').replace(/\s+/g, ' ').trim()

  return [equipamento, dataFormatada, sintoma].filter(Boolean).join(' - ')
}
  async function compartilharImagem() {
    if (gerandoImagem) return
    setGerandoImagem(true)
    try {
      const { gerarArquivosImagemFCA } = await import('../utilitarios/geradorImagemFCA')
      const { compartilharArquivosImagem } = await import('../utilitarios/geradorImagem')
      const arquivos = await gerarArquivosImagemFCA(fca)
      const legenda = montarLegendaWhatsApp(fca)
      const resultado = await compartilharArquivosImagem(arquivos, {
        titulo: `FCA – ${fca.equipamento}`,
        texto: legenda,
})

      if (resultado === 'indisponivel' || resultado === 'bloqueado') setArquivosImagem(arquivos)
    } catch (e) {
      console.error('Erro ao gerar imagem do FCA:', e)
      mostrarAviso?.('Erro ao gerar a imagem: ' + (e?.message || e), true)
    }
    setGerandoImagem(false)
  }

  function copiarTexto() {
    const texto = gerarTextoFCA(fca)
    navigator.clipboard
      .writeText(texto)
      .then(() => mostrarAviso?.('✓ Copiado!'))
      .catch(() => mostrarAviso?.('Erro ao copiar.', true))
  }

  return (
    <div className="card card-fca">

      {/* Cabeçalho */}
      <div className="fca-header">
        <div>
          <div className="fca-equipamento">🔧 FCA – {fca.equipamento}</div>
          <div className="fca-meta">por {fca.criado_por} · {data}</div>
        </div>
        <BadgeValidacao tipo={fca.validacao_tipo} autor={fca.validacao_autor} em={fca.validacao_em} />
      </div>

      {/* Corpo */}
      <div className="fca-corpo">
        <SecaoTexto icone="📌" titulo="1. FATO OBSERVADO"              texto={fca.fato} />
        <SecaoLista icone="⚠️" titulo="2. POSSÍVEIS CAUSAS"            itens={fca.causas} />
        <SecaoLista icone="🔎" titulo="3. MÉTODO DE VERIFICAÇÃO"        itens={fca.acoes_verificacao} />
        <SecaoLista icone="🛠️" titulo="4. AÇÃO CORRETIVA"              itens={fca.acao_corretiva} />
        <SecaoLista icone="📅" titulo="5. AÇÕES FUTURAS / PREVENTIVAS" itens={fca.acoes_futuras} />
        <SecaoTexto icone="✅" titulo="6. RESULTADO"                   texto={fca.resultado} />
        <SecaoFotos fotos={fca.fotos} />
      </div>

      {/* Ações */}
      <div className="fca-rodape">
        {/* Manutenção: editar e excluir */}
        {podeEditar && (
          <>
            <button className="botao botao-azul botao-pequeno" onClick={() => aoEditar(fca)}>✏ Editar</button>
            <button className="botao botao-vermelho botao-pequeno" onClick={() => aoExcluir(fca.id)}>🗑 Excluir</button>
          </>
        )}

        {/* Compartilhar como imagem e Copiar texto — disponíveis para todos */}
        <button className="botao botao-whatsapp botao-pequeno" onClick={compartilharImagem} disabled={gerandoImagem}>
          {gerandoImagem ? '⏳ Gerando…' : '📲 Compartilhar imagem'}
        </button>
        <button className="botao botao-verde botao-pequeno" onClick={copiarTexto}>
          📋 Copiar
        </button>

        {/* Produção: aprovar e reprovar */}
        {podeValidar && (
          <>
            <button
              className={`botao-validar ${fca.validacao_tipo === 'aprovado' ? 'ativo-verde' : ''}`}
              onClick={() => aoValidar(fca.id, 'aprovado', autor)}
            >✅ Aprovar</button>
            <button
              className={`botao-validar ${fca.validacao_tipo === 'reprovado' ? 'ativo-vermelho' : ''}`}
              onClick={() => aoValidar(fca.id, 'reprovado', autor)}
            >❌ Reprovar</button>
          </>
        )}
      </div>

      {/* Prévia da imagem (plano B quando o menu de compartilhar não abre sozinho) */}
      {arquivosImagem && (
        <ModalImagemCompartilhar
          arquivos={arquivosImagem}
          titulo={montarLegendaWhatsApp(fca)}
          aoFechar={() => setArquivosImagem(null)}
          mostrarAviso={mostrarAviso}
        />
      )}
    </div>
  )
}
