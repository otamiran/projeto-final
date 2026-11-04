// Lê o texto de uma FOTO (OCR) direto no navegador, usando Tesseract.js.
//
// - A biblioteca é carregada do CDN só na primeira vez que alguém usa o
//   escaneamento (mesmo esquema do jsPDF em geradorPDF.js).
// - Na primeira leitura o Tesseract baixa os dados do idioma português; depois
//   disso ele fica guardado no navegador e as próximas leituras são mais rápidas.
// - Antes de ler, a foto é reduzida, convertida para tons de cinza e passa por
//   uma CORREÇÃO DE SOMBRA (estima a cor do fundo da folha e divide a imagem
//   por ela). Isso é o que mais importa: fotos de celular quase nunca têm luz
//   uniforme, e com sombra o Tesseract lê só a parte bem iluminada e erra o resto.
//   Depois disso o contraste é esticado.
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

// Remove sombras/iluminação irregular de uma imagem em cinza (modifica `cinza`).
// Estima o "fundo" (a folha) e divide a imagem por ele: o fundo vira branco
// parejo e o texto continua escuro. Calculado em resolução reduzida (1/4)
// para ser rápido mesmo em foto grande.
function corrigirSombra(cinza, w, h) {
  const ESC = 4
  const sw = Math.max(1, Math.ceil(w / ESC))
  const sh = Math.max(1, Math.ceil(h / ESC))

  // 1) versão reduzida (média de cada bloco ESC×ESC)
  let a = new Float32Array(sw * sh)
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      let soma = 0
      let n = 0
      for (let yy = y * ESC; yy < Math.min(h, y * ESC + ESC); yy++) {
        for (let xx = x * ESC; xx < Math.min(w, x * ESC + ESC); xx++) { soma += cinza[yy * w + xx]; n++ }
      }
      a[y * sw + x] = soma / n
    }
  }

  // Raios proporcionais ao tamanho da imagem (valores calibrados para ~1500px de lado menor)
  const menor = Math.min(w, h)
  const rMax = Math.min(10, Math.max(4, Math.round(menor / 300)))   // maior que a espessura da letra
  const rMedia = Math.min(14, Math.max(6, Math.round(menor / 190))) // suaviza o fundo estimado

  // 2) filtro de MÁXIMO (apaga o texto escuro, sobra o fundo) e 3) filtro de MÉDIA (suaviza) — separáveis
  const passar = (src, raio, tipo) => {
    const tmp = new Float32Array(sw * sh)
    const dst = new Float32Array(sw * sh)
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        let acc = tipo === 'max' ? -Infinity : 0
        for (let k = -raio; k <= raio; k++) {
          const v = src[y * sw + Math.min(sw - 1, Math.max(0, x + k))]
          acc = tipo === 'max' ? Math.max(acc, v) : acc + v
        }
        tmp[y * sw + x] = tipo === 'max' ? acc : acc / (2 * raio + 1)
      }
    }
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        let acc = tipo === 'max' ? -Infinity : 0
        for (let k = -raio; k <= raio; k++) {
          const v = tmp[Math.min(sh - 1, Math.max(0, y + k)) * sw + x]
          acc = tipo === 'max' ? Math.max(acc, v) : acc + v
        }
        dst[y * sw + x] = tipo === 'max' ? acc : acc / (2 * raio + 1)
      }
    }
    return dst
  }
  a = passar(a, rMax, 'max')
  a = passar(a, rMedia, 'media')

  // 4) divide a imagem original pelo fundo (ampliando o fundo com interpolação bilinear)
  for (let y = 0; y < h; y++) {
    const fy = Math.min(sh - 1, Math.max(0, (y + 0.5) / ESC - 0.5))
    const y0 = Math.floor(fy)
    const y1 = Math.min(sh - 1, y0 + 1)
    const ty = fy - y0
    for (let x = 0; x < w; x++) {
      const fx = Math.min(sw - 1, Math.max(0, (x + 0.5) / ESC - 0.5))
      const x0 = Math.floor(fx)
      const x1 = Math.min(sw - 1, x0 + 1)
      const tx = fx - x0
      const fundo =
        a[y0 * sw + x0] * (1 - tx) * (1 - ty) + a[y0 * sw + x1] * tx * (1 - ty) +
        a[y1 * sw + x0] * (1 - tx) * ty + a[y1 * sw + x1] * tx * ty
      const g = (cinza[y * w + x] / Math.max(fundo, 1)) * 255
      cinza[y * w + x] = g > 255 ? 255 : g
    }
  }
}

// Reduz, passa para cinza, corrige sombra e estica o contraste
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
    const cinza = new Float32Array(w * h)
    for (let i = 0, p = 0; i < px.length; i += 4, p++) {
      cinza[p] = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000
    }

    corrigirSombra(cinza, w, h)

    // Limites do contraste. O lado ESCURO usa só 0,1% porque o texto costuma ocupar
    // pouquíssimos pixels (uma frase numa folha branca) — com uma cauda maior, o
    // "escuro" já seria o próprio fundo e a imagem inteira ficaria preta. O lado
    // claro ignora 2% (pontos de brilho/reflexo).
    const hist = new Uint32Array(256)
    for (let p = 0; p < cinza.length; p++) hist[Math.round(cinza[p])]++
    const total = w * h
    let acc = 0
    let baixo = 0
    let alto = 255
    for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= total * 0.001) { baixo = v; break } }
    acc = 0
    for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= total * 0.02) { alto = v; break } }

    // Faixa muito estreita (imagem quase uniforme): esticar só amplificaria ruído
    const esticar = alto - baixo >= 30
    const faixa = Math.max(alto - baixo, 1)

    for (let i = 0, p = 0; i < px.length; i += 4, p++) {
      let g = esticar ? ((cinza[p] - baixo) * 255) / faixa : cinza[p]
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

// Junta o resultado do Tesseract em texto limpo. Descarta só o que é claramente
// ruído (sombra/borda lidas como símbolo): linhas sem pelo menos 2 letras/números
// e linhas CURTAS de baixa confiança. Linha longa lida com pouca confiança é
// mantida — provavelmente é texto de verdade, só um pouco errado, e o usuário
// corrige no campo; perder a linha inteira seria pior.
export function limparTexto(data) {
  const linhas = data?.lines?.length
    ? data.lines
    : String(data?.text || '').split('\n').map(t => ({ text: t, confidence: 100 }))

  return linhas
    .map(l => ({
      texto: String(l.text || '').replace(/\s+/g, ' ').trim(),
      confianca: l.confidence ?? 100,
    }))
    .filter(l => {
      const letras = (l.texto.match(/[\p{L}\p{N}]/gu) || []).length
      if (letras < 2) return false
      return l.confianca >= CONFIANCA_MINIMA || (l.confianca >= 20 && letras >= 10)
    })
    .map(l => l.texto)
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
  // Registro para diagnóstico (F12 → Console): mostra o que o leitor enxergou, linha a linha
  console.debug('[Escanear] linhas lidas:', (data?.lines || []).map(l => ({
    texto: String(l.text || '').trim(), confianca: Math.round(l.confidence ?? 0),
  })))
  return limparTexto(data)
}
