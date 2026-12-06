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
import { lerTextoDaImagem, CONFIANCA_MIN_INSERIR } from '../utilitarios/lerTextoImagem'

// Traduz as etapas internas do Tesseract para algo que o usuário entende
function mensagemDaEtapa({ etapa, progresso }) {
  const pct = Math.round((progresso || 0) * 100)
  if (etapa === 'orientacao') return `Ajustando a posição da foto… ${pct}%`
  if (etapa === 'lendo' || etapa === 'recognizing text') return `Lendo texto… ${pct}%`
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
  const [pendente, setPendente] = useState(null)   // leitura duvidosa, esperando o usuário decidir

  // Sempre o valor MAIS RECENTE do campo — o usuário pode digitar enquanto a foto é lida
  valorRef.current = valorAtual

  useEffect(() => () => clearTimeout(timerRef.current), [])

  function avisar(texto, ehErro = false, limparEm = 0) {
    clearTimeout(timerRef.current)
    setMensagem(texto)
    setErro(ehErro)
    if (limparEm) timerRef.current = setTimeout(() => setMensagem(''), limparEm)
  }

  // Acrescenta o texto lido ao que já está no campo, em nova linha
  function anexarAoCampo(texto) {
    const atual = (valorRef.current || '').trim()
    aoReconhecer(atual ? `${atual}\n${texto}` : texto)
  }

  function inserirPendente() {
    if (!pendente) return
    anexarAoCampo(pendente.texto)
    setPendente(null)
    avisar('Texto inserido mesmo assim — confira com atenção antes de salvar.', false, 8000)
  }

  async function aoEscolherFoto(e) {
    const arquivo = e.target.files?.[0]
    e.target.value = ''   // permite escolher a mesma foto de novo
    if (!arquivo) return

    setLendo(true)
    setPendente(null)
    avisar('Preparando imagem…')
    try {
      const { texto, confianca } = await lerTextoDaImagem(arquivo, p => avisar(mensagemDaEtapa(p)))
      const pct = Math.round(confianca)
      if (!texto) {
        avisar('Nenhum texto encontrado na foto. Tente com mais luz e a câmera bem de frente.', true, 8000)
      } else if (confianca < CONFIANCA_MIN_INSERIR) {
        // Leitura duvidosa: NÃO joga no campo (viraria um texto sem sentido); o usuário decide
        setPendente({ texto })
        avisar(
          `⚠ Leitura pouco confiável (${pct}%): o texto provavelmente saiu sem sentido. ` +
          'Letra manuscrita, foto escura ou tremida costumam sair assim. ' +
          'Tente de novo com mais luz e a câmera bem de frente, ou use 🎙️ Ditar.',
          true,
        )
      } else {
        anexarAoCampo(texto)
        avisar(`✓ Texto inserido (confiança ${pct}%) — revise antes de salvar, a leitura pode errar.`, false, 8000)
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
      {pendente && (
        <span style={{ flexBasis: '100%', display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="botao-audio" onClick={inserirPendente}>Inserir mesmo assim</button>
          <button type="button" className="botao-audio" onClick={() => { setPendente(null); avisar('') }}>Descartar</button>
        </span>
      )}
    </>
  )
}
