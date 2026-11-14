// Botão compacto (só ícone) que compartilha UMA ocorrência no WhatsApp, no
// mesmo formato em que ela aparece ao lado do FCA. Feito para ficar ao lado do
// botão de minimizar a ocorrência, no cabeçalho do painel "Ocorrência de origem".
//
// Uso:
//   <BotaoCompartilharOcorrencia ocorrencia={ocorrencia} />
//
// Props opcionais:
//   className  classe do botão (padrão: "botao-fechar-modal", o botão de ícone do app)
//   style      estilo extra
//   incluirFotos  false para não mandar os links das fotos (padrão: true)

import { gerarTextoOcorrencia } from '../utilitarios/textoOcorrencia'

export default function BotaoCompartilharOcorrencia({
  ocorrencia, className = 'botao-fechar-modal', style, incluirFotos = true,
}) {
  if (!ocorrencia) return null

  function compartilhar(e) {
    // Se o cabeçalho for clicável para minimizar, este clique NÃO deve minimizar
    e.stopPropagation()
    const texto = gerarTextoOcorrencia(ocorrencia, { incluirFotos })
    window.open('https://wa.me/?text=' + encodeURIComponent(texto), '_blank')
  }

  return (
    <button
      type="button"
      className={className}
      style={style}
      onClick={compartilhar}
      title="Compartilhar esta ocorrência no WhatsApp"
      aria-label="Compartilhar ocorrência no WhatsApp"
    >
      📲
    </button>
  )
}
