// Botão de escaneamento de texto por FOTO (OCR).
//
// Usa a mesma interface do BotaoAudio (valorAtual / aoReconhecer), então pode
// ficar ao lado dele em qualquer campo de texto.
//   📷 Escanear → abre a CÂMERA traseira direto (atributo capture="environment")
//   🖼 Galeria  → escolher uma foto que já foi tirada
// No computador, `capture` é ignorado e os dois abrem o seletor de arquivos.
// O texto lido é ANEXADO ao que já está no campo (em nova linha), para revisar.
//
// A leitura em si está em utilitarios/lerTextoImagem.js.

import { useEffect, useRef, useState } from 'react'
import { lerTextoDaImagem } from '../utilitarios/lerTextoImagem'

// Traduz as etapas internas do Tesseract para algo que o usuário entende
function mensagemDaEtapa({ etapa, progresso }) {
  if (etapa === 'recognizing text') return `Lendo texto… ${Math.round((progresso || 0) * 100)}%`
  if (etapa === 'loading language traineddata') return 'Baixando idioma português (só na 1ª vez)…'
  if (etapa === 'preparando') return 'Preparando imagem…'
  return 'Iniciando leitor de texto…'
}

export default function BotaoScanner({ valorAtual, aoReconhecer, titulo }) {
  const inputCameraRef = useRef(null)
  const inputGaleriaRef = useRef(null)
  const valorRef = useRef(valorAtual)
  const timerRef = useRef(null)
  const [lendo, setLendo] = useState(false)
  const [mensagem, setMensagem] = useState('')
  const [erro, setErro] = useState(false)

  // Sempre o valor MAIS RECENTE do campo — o usuário pode digitar enquanto a foto é lida
  valorRef.current = valorAtual

  useEffect(() => () => clearTimeout(timerRef.current), [])

  function avisar(texto, ehErro = false, limparEm = 0) {
    clearTimeout(timerRef.current)
    setMensagem(texto)
    setErro(ehErro)
    if (limparEm) timerRef.current = setTimeout(() => setMensagem(''), limparEm)
  }

  async function aoEscolherFoto(e) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''   // permite escolher a mesma foto de novo
    if (!arquivo) return

    setLendo(true)
    avisar('Preparando imagem…')
    try {
      const texto = await lerTextoDaImagem(arquivo, p => avisar(mensagemDaEtapa(p)))
      if (!texto) {
        avisar('Nenhum texto encontrado na foto. Tente com mais luz e a câmera bem de frente.', true, 8000)
      } else {
        const atual = (valorRef.current || '').trim()
        aoReconhecer(atual ? `${atual}\n${texto}` : texto)
        avisar('✓ Texto inserido — revise antes de salvar, a leitura pode errar.', false, 8000)
      }
    } catch (err) {
      console.error('Erro ao escanear texto:', err)
      avisar(err?.message || 'Não foi possível ler o texto da foto.', true, 8000)
    }
    setLendo(false)
  }

  return (
    <>
      {/* Câmera: capture="environment" faz o celular abrir a câmera traseira direto */}
      <input
        ref={inputCameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={aoEscolherFoto}
      />
      {/* Galeria: sem capture, abre o seletor de fotos já existentes */}
      <input
        ref={inputGaleriaRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={aoEscolherFoto}
      />
      <button
        type="button"
        className="botao-audio"
        onClick={() => inputCameraRef.current?.click()}
        disabled={lendo}
        title={titulo || 'Tire uma foto para copiar o texto dela'}
      >
        {lendo ? '⏳ Lendo…' : '📷 Escanear'}
      </button>
      {!lendo && (
        <button
          type="button"
          className="botao-audio"
          onClick={() => inputGaleriaRef.current?.click()}
          title="Escolher uma foto que já está na galeria"
        >
          🖼 Galeria
        </button>
      )}
      {mensagem && (
        <span
          role="status"
          style={{
            flexBasis: '100%',
            fontSize: 11,
            marginTop: 2,
            color: erro ? 'var(--vermelho)' : 'var(--cor-apagado)',
          }}
        >
          {mensagem}
        </span>
      )}
    </>
  )
}
