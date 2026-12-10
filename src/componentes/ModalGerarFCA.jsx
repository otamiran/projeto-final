// Janela da aba FCA: "✨ Gerar com IA". Lista as ocorrências ABERTAS, a pessoa
// escolhe uma e a IA monta um RASCUNHO do FCA (nada é salvo aqui: o rascunho
// abre no formulário do FCA para ser revisado).
//
// Props:
//   abertos      relatórios abertos (de onde saem as ocorrências)
//   fcas         FCAs existentes (para avisar "já tem FCA")
//   aoFechar()
//   aoGerado(rascunho, meta)

import { useEffect, useMemo, useRef, useState } from 'react'
import { listarOcorrenciasAbertas, ocorrenciaParaIA, montarRascunho } from '../utilitarios/ocorrenciasParaFCA'
import { gerarFcaComIA } from '../utilitarios/gerarFcaComIA'

// normaliza para busca sem acento/maiúscula
const norm = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function dataBR(iso) {
  return iso ? new Date(iso + 'T12:00').toLocaleDateString('pt-BR') : 'sem data'
}

export default function ModalGerarFCA({ abertos, fcas, aoFechar, aoGerado }) {
  const [busca, setBusca] = useState('')
  const [escolhida, setEscolhida] = useState(null)   // chave "relatorioId:indice"
  const [gerando, setGerando] = useState(false)
  const [erro, setErro] = useState('')
  const ativo = useRef(true)                          // evita atualizar tela depois de fechada

  useEffect(() => () => { ativo.current = false }, [])

  const todas = useMemo(() => listarOcorrenciasAbertas(abertos, fcas), [abertos, fcas])
  const visiveis = useMemo(() => {
    const termos = norm(busca).split(/\s+/).filter(Boolean)
    if (termos.length === 0) return todas
    return todas.filter(o => {
      const texto = norm(`${o.equipamento} ${o.sintoma} ${o.setor} ${o.turno} ${dataBR(o.data)} ${o.item.solucao || ''}`)
      return termos.every(t => texto.includes(t))
    })
  }, [todas, busca])

  const selecionada = todas.find(o => o.chave === escolhida) || null

  async function gerar() {
    if (!selecionada || gerando) return
    setGerando(true)
    setErro('')
    const resultado = await gerarFcaComIA(ocorrenciaParaIA(selecionada))
    if (!ativo.current) return
    setGerando(false)
    if (!resultado.ok) { setErro(resultado.erro); return }
    aoGerado(montarRascunho(selecionada, resultado.fca), resultado.meta)
  }

  return (
    <div className="fundo-modal" onClick={e => e.target === e.currentTarget && aoFechar()}>
      <div className="modal modal-grande">
        <div className="modal-cabecalho">
          <h2>✨ Gerar FCA com IA</h2>
          <button className="botao-fechar-modal" onClick={aoFechar}>✕</button>
        </div>

        <div className="modal-corpo">
          <p className="texto-apagado" style={{ margin: 0, fontSize: 12 }}>
            Escolha a ocorrência aberta. A IA monta um <strong>rascunho</strong> do FCA;
            você revisa e edita antes de salvar.
          </p>

          <input
            type="search"
            placeholder="Buscar por equipamento, sintoma, setor…"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            disabled={gerando}
            aria-label="Buscar ocorrência"
          />

          <div
            role="listbox"
            aria-label="Ocorrências abertas"
            style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: '42vh', overflowY: 'auto' }}
          >
            {todas.length === 0 && (
              <p className="texto-apagado" style={{ textAlign: 'center', padding: '16px 0' }}>
                Nenhuma ocorrência aberta no momento.
              </p>
            )}
            {todas.length > 0 && visiveis.length === 0 && (
              <p className="texto-apagado" style={{ textAlign: 'center', padding: '16px 0' }}>
                Nenhuma ocorrência encontrada para “{busca.trim()}”.
              </p>
            )}

            {visiveis.map(o => {
              const marcada = o.chave === escolhida
              return (
                <button
                  key={o.chave}
                  type="button"
                  role="option"
                  aria-selected={marcada}
                  disabled={gerando}
                  onClick={() => { setEscolhida(o.chave); setErro('') }}
                  style={{
                    textAlign: 'left',
                    padding: '10px 12px',
                    borderRadius: 'var(--raio)',
                    border: `1px solid ${marcada ? 'var(--ambar)' : 'var(--cor-borda)'}`,
                    background: marcada ? 'rgba(240, 165, 0, 0.10)' : 'var(--cor-fundo-2)',
                    color: 'var(--cor-texto)',
                    cursor: gerando ? 'default' : 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                    <strong>🔧 {o.equipamento || '(sem equipamento)'}</strong>
                    {o.jaTemFca && (
                      <span style={{ fontSize: 11, color: 'var(--verde)', whiteSpace: 'nowrap' }}>✓ já tem FCA</span>
                    )}
                  </div>
                  {o.sintoma && (
                    <div
                      style={{
                        fontSize: 12, marginTop: 3, color: 'var(--cor-label)',
                        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                      }}
                    >
                      {o.sintoma}
                    </div>
                  )}
                  <div className="texto-apagado" style={{ fontSize: 11, marginTop: 4 }}>
                    {[o.setor, o.turno, dataBR(o.data)].filter(Boolean).join(' · ')}
                  </div>
                </button>
              )
            })}
          </div>

          {selecionada?.jaTemFca && !gerando && (
            <p style={{ margin: 0, fontSize: 12, color: 'var(--ambar)' }}>
              Já existe um FCA para esta ocorrência. Você pode gerar outro rascunho mesmo assim.
            </p>
          )}

          {erro && (
            <div
              role="alert"
              style={{
                fontSize: 12, padding: '8px 10px', borderRadius: 'var(--raio)',
                border: '1px solid rgba(224, 80, 80, 0.5)', background: 'rgba(224, 80, 80, 0.10)', color: 'var(--vermelho)',
              }}
            >
              {erro}
            </div>
          )}

          {gerando && (
            <p role="status" className="texto-apagado" style={{ margin: 0, fontSize: 12 }}>
              ⏳ Gerando o FCA com IA… pode levar alguns segundos.
            </p>
          )}
        </div>

        <div className="modal-corpo" style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <button className="botao" style={{ flex: 1, justifyContent: 'center' }} onClick={aoFechar}>Cancelar</button>
          <button
            className="botao botao-destaque"
            style={{ flex: 2, justifyContent: 'center' }}
            onClick={gerar}
            disabled={!selecionada || gerando}
          >
            {gerando ? '⏳ Gerando…' : '✨ Gerar FCA com esta ocorrência'}
          </button>
        </div>
      </div>
    </div>
  )
}
