// Lê o texto de uma FOTO (OCR) direto no navegador, usando Tesseract.js.
//
// - A biblioteca é carregada do CDN só na primeira vez que alguém usa o
//   escaneamento (mesmo esquema do jsPDF em geradorPDF.js).
// - Na primeira leitura o Tesseract baixa os dados do idioma português; depois
//   disso ele fica guardado no navegador e as próximas leituras são mais rápidas.
// - Antes de ler, a foto é reduzida, convertida para tons de cinza e tem o
//   contraste esticado — isso melhora bastante o resultado em fotos de
//   celular com sombra ou iluminação ruim.
//
// Funciona melhor com texto IMPRESSO ou letra de forma bem legível. Letra
// cursiva/manuscrita corrida costuma sair com erros — por isso quem chama
// deve sempre deixar o usuário revisar o texto antes de salvar.

const URL_TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'
const IDIOMA = 'por'
const LADO_MAX = 2000        // px — fotos maiores são reduzidas (mais rápido, sem perder leitura)
const CONFIANCA_MINIMA = 35  // linhas com confiança menor que isso são descartadas como "lixo"

let _carregando = null

function carregarTesseract() {
  if (typeof window !== 'undefined' && window.Tesseract) return Promise.resolve()
  if (!_carregando) {
    _carregando = new Promise((ok, erro) => {
      const script = document.createElement('script')
      script.src = URL_TESSERACT
      script.onload = ok
      script.onerror = () => {
        _carregando = null   // permite tentar de novo depois
        script.remove()
        erro(new Error('Não foi possível carregar o leitor de texto. Verifique a internet e tente de novo.'))
      }
      document.head.appendChild(script)
    })
  }
  return _carregando
}

// Reduz, passa para cinza e estica o contraste (ignora os 2% mais escuros/claros)
export async function prepararImagem(arquivo, ladoMax = LADO_MAX) {
  const url = URL.createObjectURL(arquivo)
  try {
    const img = await new Promise((ok, erro) => {
      const el = new Image()
      el.onload = () => ok(el)
      el.onerror = () => erro(new Error('Não foi possível abrir essa imagem.'))
      el.src = url
    })

    let w = img.naturalWidth || img.width
    let h = img.naturalHeight || img.height
    const r = Math.min(1, ladoMax / Math.max(w, h))
    w = Math.max(1, Math.round(w * r))
    h = Math.max(1, Math.round(h * r))

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)   // navegadores atuais já respeitam a rotação EXIF da foto

    const dados = ctx.getImageData(0, 0, w, h)
    const px = dados.data
    const hist = new Uint32Array(256)
    for (let i = 0; i < px.length; i += 4) {
      const g = ((px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000) | 0
      px[i] = g
      hist[g]++
    }

    // Limites do contraste. O lado ESCURO usa só 0,1% porque o texto costuma ocupar
    // pouquíssimos pixels (uma frase numa folha branca) — com uma cauda maior, o
    // "escuro" já seria o próprio fundo e a imagem inteira ficaria preta. O lado
    // claro ignora 2% (pontos de brilho/reflexo).
    const total = w * h
    let acc = 0
    let baixo = 0
    let alto = 255
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total * 0.001) { baixo = v; break } }
    acc = 0
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= total * 0.02) { alto = v; break } }

    // Faixa muito estreita (imagem quase uniforme): esticar só amplificaria ruído → mantém em cinza
    const esticar = alto - baixo >= 30
    const faixa = Math.max(alto - baixo, 1)

    for (let i = 0; i < px.length; i += 4) {
      let g = esticar ? ((px[i] - baixo) * 255) / faixa : px[i]
      g = g < 0 ? 0 : g > 255 ? 255 : g
      px[i] = px[i + 1] = px[i + 2] = g
      px[i + 3] = 255
    }
    ctx.putImageData(dados, 0, 0)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Junta o resultado do Tesseract em texto limpo: tira linhas de baixa confiança
// (ruído de sombra/borda) e linhas sem pelo menos 2 letras/números.
export function limparTexto(data) {
  const linhas = data?.lines?.length
    ? data.lines
    : String(data?.text || '').split('\n').map(t => ({ text: t, confidence: 100 }))

  return linhas
    .filter(l => (l.confidence ?? 100) >= CONFIANCA_MINIMA)
    .map(l => String(l.text || '').replace(/\s+/g, ' ').trim())
    .filter(t => (t.match(/[\p{L}\p{N}]/gu) || []).length >= 2)
    .join('\n')
}

// arquivo: File/Blob de imagem. aoProgresso({ etapa, progresso }) é opcional.
// Retorna o texto encontrado ('' se não achou nada).
export async function lerTextoDaImagem(arquivo, aoProgresso) {
  aoProgresso?.({ etapa: 'preparando', progresso: 0 })
  const [canvas] = await Promise.all([prepararImagem(arquivo), carregarTesseract()])

  const { data } = await window.Tesseract.recognize(canvas, IDIOMA, {
    logger: m => { if (m?.status) aoProgresso?.({ etapa: m.status, progresso: m.progress || 0 }) },
  })
  return limparTexto(data)
}
