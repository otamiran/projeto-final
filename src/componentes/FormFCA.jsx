// Formulario de criacao/edicao de FCA
// Cada secao tem uma lista dinamica de topicos

import { useState } from 'react'
import UploadFotos from './UploadFotos'
import { bd, BUCKET_FOTOS } from '../utilitarios/supabase'
import { reduzirImagem } from '../utilitarios/reduzirImagem'

// Lista de topicos com adicionar/remover/editar cada item
function ListaTopicos({ rotulo, icone, itens, aoMudar }) {
  const [novo, setNovo] = useState('')

  function adicionar() {
    const texto = novo.trim()
    if (!texto) return
    aoMudar([...itens, texto])
    setNovo('')
  }

  function remover(idx) { aoMudar(itens.filter((_, i) => i !== idx)) }

  function editar(idx, valor) {
    const copia = [...itens]
    copia[idx] = valor
    aoMudar(copia)
  }

  return (
    <div className="fca-secao-form">
      <div className="fca-secao-titulo">{icone} {rotulo}</div>

      {itens.map((item, idx) => (
        <div key={idx} className="fca-item-row">
          <span className="fca-bullet">•</span>
          <input className="fca-input-item" value={item} onChange={e => editar(idx, e.target.value)} />
          <button className="fca-btn-remover" onClick={() => remover(idx)}>✕</button>
        </div>
      ))}

      <div className="fca-item-row">
        <span className="fca-bullet" style={{ opacity: 0.3 }}>+</span>
        <input
          className="fca-input-item fca-input-novo"
          placeholder={`Adicionar item...`}
          value={novo}
          onChange={e => setNovo(e.target.value)}
          onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), adicionar())}
        />
        <button className="fca-btn-adicionar" onClick={adicionar}>+</button>
      </div>
    </div>
  )
}

const VAZIO = {
  equipamento: '', fato: '',
  causas: [], acoes_verificacao: [], acao_corretiva: [], acoes_futuras: [],
  resultado: '',
}

export default function FormFCA({ inicial, aoSalvar, aoFechar, salvando }) {
  const [form, setForm] = useState(inicial ? { ...VAZIO, ...inicial } : VAZIO)

  const ev    = k => e  => setForm(f => ({ ...f, [k]: e.target.value }))
  const lista = k => v  => setForm(f => ({ ...f, [k]: v }))

  // ── Fotos do FCA ──────────────────────────────────────────────────────────
  // Cada foto: { file, dataUrl, url, path, legenda } — `url/path` só existem
  // depois do envio ao Supabase Storage (fotos já salvas antes chegam prontas).
  const [fotos, setFotos] = useState(() =>
    (inicial?.fotos || []).map(f => ({
      url: f.url, path: f.path, dataUrl: f.url, file: null, legenda: f.legenda || '',
    }))
  )
  const [enviandoFotos, setEnviandoFotos] = useState(false)

  // Lê todos os arquivos e só então acrescenta, NA ORDEM em que foram escolhidos
  // (o leitor do navegador termina primeiro os arquivos menores, o que embaralharia).
  async function adicionarFotos(arquivos) {
    const lidas = await Promise.all(arquivos.map(arquivo => new Promise(resolver => {
      const leitor = new FileReader()
      leitor.onload = e => resolver({ file: arquivo, dataUrl: e.target.result, url: null, path: null, legenda: '' })
      leitor.onerror = () => resolver(null)
      leitor.readAsDataURL(arquivo)
    })))
    setFotos(f => [...f, ...lidas.filter(Boolean)])
  }
  const removerFoto  = indice => setFotos(f => f.filter((_, i) => i !== indice))
  const editarLegenda = (indice, texto) => setFotos(f => f.map((foto, i) => (i === indice ? { ...foto, legenda: texto } : foto)))

  // Envia as fotos novas (reduzidas) ao Storage. Retorna { enviadas, falhas }.
  async function enviarFotos() {
    const enviadas = []
    let falhas = 0
    for (let i = 0; i < fotos.length; i++) {
      const foto = fotos[i]
      if (foto.url && foto.path) {            // já enviada antes: reaproveita
        enviadas.push({ url: foto.url, path: foto.path, legenda: foto.legenda || '' })
        continue
      }
      if (!foto.file) continue

      const arquivo = await reduzirImagem(foto.file)
      const caminho = `fca/${Date.now()}_${i}_${Math.random().toString(36).slice(2, 6)}`
      const { error } = await bd.storage
        .from(BUCKET_FOTOS)
        .upload(caminho, arquivo, { upsert: true, contentType: arquivo.type || 'image/jpeg' })
      if (error) { falhas++; continue }

      const { data } = bd.storage.from(BUCKET_FOTOS).getPublicUrl(caminho)
      enviadas.push({ url: data.publicUrl, path: caminho, legenda: foto.legenda || '' })
    }
    return { enviadas, falhas }
  }

  async function handleSalvar() {
    if (!form.equipamento.trim()) { alert('Informe o equipamento.'); return }
    if (!form.fato.trim())        { alert('Informe o fato observado.'); return }

    setEnviandoFotos(true)
    let resultado
    try {
      resultado = await enviarFotos()
    } finally {
      setEnviandoFotos(false)
    }
    // Não salva se alguma foto falhou: senão ela se perderia sem ninguém notar
    if (resultado.falhas > 0) {
      alert(`Não foi possível enviar ${resultado.falhas} foto(s). Verifique a internet e tente salvar de novo.`)
      return
    }

    const dados = { ...form }
    // Só manda a coluna `fotos` quando há foto (ou o FCA já tinha o campo): assim
    // FCAs sem foto continuam salvando normalmente mesmo antes de rodar o SQL
    // supabase/sql/fca_fotos.sql no banco.
    if (resultado.enviadas.length > 0 || (inicial && 'fotos' in inicial)) dados.fotos = resultado.enviadas
    else delete dados.fotos
    aoSalvar(dados)
  }

  return (
    <div className="form-fca">

      {/* Equipamento */}
      <div className="fca-secao-form">
        <div className="fca-secao-titulo">🔧 EQUIPAMENTO</div>
        <input className="fca-input-texto" placeholder="Ex: Prensa Compacta 07"
          value={form.equipamento} onChange={ev('equipamento')} />
      </div>

      {/* 1. Fato */}
      <div className="fca-secao-form">
        <div className="fca-secao-titulo">📌 1. FATO OBSERVADO</div>
        <textarea className="fca-textarea" rows={3}
          placeholder="Descreva o que foi observado..."
          value={form.fato} onChange={ev('fato')} />
      </div>

      {/* 2 a 5 — listas */}
      <ListaTopicos rotulo="2. POSSÍVEIS CAUSAS"            icone="⚠️" itens={form.causas}            aoMudar={lista('causas')} />
      <ListaTopicos rotulo="3. MÉTODO DE VERIFICAÇÃO"        icone="🔎" itens={form.acoes_verificacao} aoMudar={lista('acoes_verificacao')} />
      <ListaTopicos rotulo="4. AÇÃO CORRETIVA"              icone="🛠️" itens={form.acao_corretiva}    aoMudar={lista('acao_corretiva')} />
      <ListaTopicos rotulo="5. AÇÕES FUTURAS / PREVENTIVAS" icone="📅" itens={form.acoes_futuras}     aoMudar={lista('acoes_futuras')} />

      {/* 6. Resultado */}
      <div className="fca-secao-form">
        <div className="fca-secao-titulo">✅ 6. RESULTADO</div>
        <textarea className="fca-textarea" rows={3}
          placeholder="Descreva o resultado após as intervenções..."
          value={form.resultado} onChange={ev('resultado')} />
      </div>

      {/* Fotos — aparecem no cartão do FCA e na imagem compartilhada */}
      <div className="fca-secao-form">
        <UploadFotos
          fotos={fotos}
          aoAdicionar={adicionarFotos}
          aoRemover={removerFoto}
          aoEditarLegenda={editarLegenda}
        />
      </div>

      <div className="fca-form-botoes">
        <button className="botao botao-destaque" onClick={handleSalvar} disabled={salvando || enviandoFotos}>
          {enviandoFotos ? 'Enviando fotos...' : salvando ? 'Salvando...' : '💾 Salvar FCA'}
        </button>
        <button className="botao" onClick={aoFechar}>Cancelar</button>
      </div>
    </div>
  )
}
