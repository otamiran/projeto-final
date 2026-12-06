// Prévia da imagem gerada + botões para compartilhar, baixar ou copiar.
//
// É o "plano B" do compartilhamento direto: aparece quando o aparelho não abre o
// menu de compartilhar sozinho (computador) ou quando o navegador exige um toque
// novo (passou tempo demais gerando a imagem). Aqui o toque em "Compartilhar" é
// sempre direto, então funciona em qualquer aparelho que saiba compartilhar.

import { useEffect, useMemo, useState } from 'react'
import {
  compartilharArquivosImagem, podeCompartilharArquivos,
  baixarArquivos, copiarImagem, podeCopiarImagem,
} from '../utilitarios/geradorImagem'

export default function ModalImagemCompartilhar({ arquivos, titulo, aoFechar, mostrarAviso }) {
  const [ocupado, setOcupado] = useState(false)
  const [largas, setLargas] = useState({})   // imagens bem mais largas que altas (FCA em várias colunas)

  // Endereços temporários das imagens para mostrar a prévia (liberados ao fechar)
  const previas = useMemo(() => arquivos.map(a => URL.createObjectURL(a)), [arquivos])
  useEffect(() => () => previas.forEach(u => URL.revokeObjectURL(u)), [previas])

  const podeCompartilhar = podeCompartilharArquivos(arquivos)
  const podeCopiar = podeCopiarImagem() && arquivos.length === 1

  async function compartilhar() {
    setOcupado(true)
    const r = await compartilharArquivosImagem(arquivos, { titulo })
    setOcupado(false)
    if (r === 'compartilhado') aoFechar()
    else if (r === 'bloqueado') mostrarAviso?.('Não foi possível abrir o compartilhamento. Use Baixar.', true)
  }

  async function baixar() {
    await baixarArquivos(arquivos)
    mostrarAviso?.(arquivos.length > 1 ? `✓ ${arquivos.length} imagens baixadas!` : '✓ Imagem baixada!')
  }

  async function copiar() {
    try {
      await copiarImagem(arquivos[0])
      mostrarAviso?.('✓ Imagem copiada! Cole na conversa.')
    } catch {
      mostrarAviso?.('Não foi possível copiar a imagem. Use Baixar.', true)
    }
  }

  return (
    <div className="fundo-modal" onClick={e => e.target === e.currentTarget && aoFechar()}>
      <div className="modal modal-grande">
        <div className="modal-cabecalho">
          <h2>🖼 {titulo || 'Imagem'}</h2>
          <button className="botao-fechar-modal" onClick={aoFechar}>✕</button>
        </div>

        <div className="modal-corpo" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
          {previas.map((src, i) => (
            // Imagem larga (várias colunas lado a lado) rola na horizontal em tamanho
            // legível; as demais ocupam a largura da janela.
            <div key={src} style={{ overflowX: 'auto' }}>
              <img
                src={src}
                alt={`Prévia ${i + 1} de ${previas.length}`}
                onLoad={e => {
                  const { naturalWidth: w, naturalHeight: h } = e.currentTarget
                  setLargas(l => ({ ...l, [i]: w > h * 1.4 }))
                }}
                style={largas[i]
                  ? { height: '55vh', maxWidth: 'none', display: 'block', borderRadius: 6, border: '1px solid var(--cor-borda)' }
                  : { width: '100%', display: 'block', borderRadius: 6, border: '1px solid var(--cor-borda)' }}
              />
            </div>
          ))}
        </div>

        <div className="modal-corpo" style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          {podeCompartilhar && (
            <button className="botao botao-whatsapp" style={{ flex: 2, justifyContent: 'center' }} onClick={compartilhar} disabled={ocupado}>
              📲 Compartilhar
            </button>
          )}
          <button className="botao botao-verde" style={{ flex: 1, justifyContent: 'center' }} onClick={baixar}>
            ⬇ Baixar
          </button>
          {podeCopiar && (
            <button className="botao" style={{ flex: 1, justifyContent: 'center' }} onClick={copiar}>
              📋 Copiar imagem
            </button>
          )}
          <button className="botao" style={{ flex: 1, justifyContent: 'center' }} onClick={aoFechar}>Fechar</button>
        </div>
      </div>
    </div>
  )
}
