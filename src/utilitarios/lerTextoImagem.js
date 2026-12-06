// Lê o texto de uma FOTO (OCR) direto no navegador, usando Tesseract.js.
//
// - A biblioteca é carregada do CDN só na primeira vez que alguém usa o
//   escaneamento (mesmo esquema do jsPDF em geradorPDF.js).
// - Na primeira leitura o Tesseract baixa os dados do idioma português; depois
//   disso ele fica guardado no navegador e as próximas leituras são mais rápidas.
//
// O que é feito com a foto antes (e depois) de ler:
//   1. Reduz a foto, passa para cinza e corrige SOMBRA (estima a cor do fundo da
//      folha e divide a imagem por ela) e estica o contraste.
//   2. Descobre se a foto está GIRADA (90°, 180°, 270°) e INCLINADA e endireita.
//      O Tesseract só lê bem texto na horizontal e com menos de ~5° de
//      inclinação: foto torta ou de lado vira um texto sem sentido.
//   3. Lê. Se a confiança ficar baixa, tenta de novo com uma variante da imagem
//      (sem a correção de sombra) e fica com a melhor.
//   4. Devolve também a CONFIANÇA da leitura (0–100). Quem chama não deve
//      inserir texto de baixa confiança sem avisar — é o que gera "texto
//      desconexo" (letra manuscrita, foto escura/tremida, etc.).
//
// Funciona melhor com texto IMPRESSO ou letra de forma bem legível. Letra
// cursiva/manuscrita corrida NÃO é lida de forma confiável por este leitor.

const URL_TESSERACT = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js'
const IDIOMA = 'por'
const LADO_MAX = 2000           // px — fotos maiores são reduzidas (mais rápido, sem perder leitura)
const LADO_AMOSTRA = 1400       // px — tamanho usado para testar orientações (mais rápido)
const TEMPO_MAX_TENTATIVAS = 30000   // ms — passado isso, não tenta mais variações (foto sem solução)

// Confiança (0–100) média das palavras lidas:
export const CONFIANCA_BOA = 78            // a partir daqui a leitura é aceita sem tentar mais nada
export const CONFIANCA_MIN_INSERIR = 60    // abaixo disso o texto NÃO é inserido sem o usuário confirmar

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

// ── Imagem: carregar, normalizar, girar ──────────────────────────────────────

function novoCanvas(w, h) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

// Foto → canvas colorido, já reduzido e com a rotação EXIF aplicada
async function carregarImagemOriginal(arquivo, ladoMax = LADO_MAX) {
  const url = URL.createObjectURL(arquivo)
  try {
    const img = await new Promise((ok, erro) => {
      const el = new Image()
      el.onload = () => ok(el)
      el.onerror = () => erro(new Error('Não foi possível abrir essa imagem.'))
      el.src = url
    })
    const w0 = img.naturalWidth || img.width
    const h0 = img.naturalHeight || img.height
    const r = Math.min(1, ladoMax / Math.max(w0, h0))
    const canvas = novoCanvas(w0 * r, h0 * r)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)   // navegadores atuais já respeitam a rotação EXIF
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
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

// Cinza + (opcional) correção de sombra + contraste esticado. Devolve um canvas novo.
function normalizar(canvasColorido, { sombra = true } = {}) {
  const w = canvasColorido.width
  const h = canvasColorido.height
  const canvas = novoCanvas(w, h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  ctx.drawImage(canvasColorido, 0, 0)

  const dados = ctx.getImageData(0, 0, w, h)
  const px = dados.data
  const cinza = new Float32Array(w * h)
  for (let i = 0, p = 0; i < px.length; i += 4, p++) {
    cinza[p] = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000
  }

  if (sombra) corrigirSombra(cinza, w, h)

  // Limites do contraste. O lado ESCURO usa só 0,1% porque o texto costuma ocupar
  // pouquíssimos pixels (uma frase numa folha branca) — com uma cauda maior, o
  // "escuro" já seria o próprio fundo e a imagem inteira ficaria preta. O lado
  // claro ignora 2% (pontos de brilho/reflexo).
  const hist = new Uint32Array(256)
  for (let p = 0; p < cinza.length; p++) hist[Math.min(255, Math.max(0, Math.round(cinza[p])))]++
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
}

// Mantido por compatibilidade: foto → canvas cinza normalizado
export async function prepararImagem(arquivo, ladoMax = LADO_MAX) {
  return normalizar(await carregarImagemOriginal(arquivo, ladoMax))
}

function reduzir(canvas, ladoMax) {
  const r = Math.min(1, ladoMax / Math.max(canvas.width, canvas.height))
  if (r === 1) return canvas
  const out = novoCanvas(canvas.width * r, canvas.height * r)
  out.getContext('2d').drawImage(canvas, 0, 0, out.width, out.height)
  return out
}

// Cor média dos 4 cantos (cor do "fundo", usada para preencher as quinas ao girar)
function corDeFundo(canvas) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const t = Math.min(8, canvas.width, canvas.height)
  let soma = 0
  let n = 0
  for (const [x, y] of [[0, 0], [canvas.width - t, 0], [0, canvas.height - t], [canvas.width - t, canvas.height - t]]) {
    const d = ctx.getImageData(x, y, t, t).data
    for (let i = 0; i < d.length; i += 4) { soma += d[i]; n++ }
  }
  const g = Math.round(soma / n)
  return `rgb(${g},${g},${g})`
}

// Gira o canvas (graus, sentido horário), ampliando a tela para não cortar nada
function girar(canvas, graus) {
  if (Math.abs(graus) < 0.01) return canvas
  const rad = (graus * Math.PI) / 180
  const c = Math.abs(Math.cos(rad))
  const s = Math.abs(Math.sin(rad))
  const w = canvas.width
  const h = canvas.height
  const out = novoCanvas(w * c + h * s, w * s + h * c)
  const ctx = out.getContext('2d')
  ctx.fillStyle = corDeFundo(canvas)
  ctx.fillRect(0, 0, out.width, out.height)
  ctx.translate(out.width / 2, out.height / 2)
  ctx.rotate(rad)
  ctx.drawImage(canvas, -w / 2, -h / 2)
  return out
}

// ── Orientação e inclinação (sem OCR): perfil de projeção das linhas de texto ─
// Se o texto está na horizontal, os pixels de "tinta" se concentram em poucas
// linhas (picos e vales fortes no histograma por linha). Girando a imagem aos
// poucos, o ângulo que maximiza essa concentração é o ângulo certo.

// Pixels de "tinta" (a classe minoritária: texto escuro no claro, ou claro no escuro)
function pontosDeTinta(canvas) {
  const mini = reduzir(canvas, 700)
  const w = mini.width
  const h = mini.height
  const d = mini.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data
  const hist = new Uint32Array(256)
  for (let i = 0; i < d.length; i += 4) hist[d[i]]++

  // limiar de Otsu
  const total = w * h
  let soma = 0
  for (let t = 0; t < 256; t++) soma += t * hist[t]
  let somaB = 0
  let wB = 0
  let melhorVar = -1
  let limiar = 128
  for (let t = 0; t < 256; t++) {
    wB += hist[t]
    if (!wB) continue
    const wF = total - wB
    if (!wF) break
    somaB += t * hist[t]
    const mB = somaB / wB
    const mF = (soma - somaB) / wF
    const v = wB * wF * (mB - mF) * (mB - mF)
    if (v > melhorVar) { melhorVar = v; limiar = t }
  }
  let abaixo = 0
  for (let t = 0; t <= limiar; t++) abaixo += hist[t]
  const tintaEhEscura = abaixo <= total / 2

  const xs = []
  const ys = []
  for (let y = 0, i = 0; y < h; y++) {
    for (let x = 0; x < w; x++, i += 4) {
      if ((d[i] <= limiar) === tintaEhEscura) { xs.push(x); ys.push(y) }
    }
  }
  // amostra no máximo ~60 mil pontos
  const passo = Math.max(1, Math.ceil(xs.length / 60000))
  const px = new Int16Array(Math.ceil(xs.length / passo))
  const py = new Int16Array(px.length)
  for (let k = 0, i = 0; i < xs.length; i += passo, k++) { px[k] = xs[i]; py[k] = ys[i] }
  return { xs: px, ys: py, w, h }
}

// Quão "alinhadas em linhas" ficam as tintas se a imagem girar `grau` graus.
// trocar=true avalia o alinhamento em COLUNAS (texto na vertical).
function pontuacaoAngulo(p, grau, trocar) {
  const rad = (grau * Math.PI) / 180
  const c = Math.cos(rad)
  const s = Math.sin(rad)
  const deslocamento = Math.max(p.w, p.h)
  const bins = new Float32Array(deslocamento * 2 + 4)
  const A = trocar ? p.ys : p.xs
  const B = trocar ? p.xs : p.ys
  for (let i = 0; i < A.length; i++) bins[Math.round(B[i] * c - A[i] * s + deslocamento)]++
  let pontos = 0
  for (let i = 0; i < bins.length; i++) pontos += bins[i] * bins[i]
  return pontos
}

function melhorAngulo(p, trocar = false) {
  let melhor = { grau: 0, pontos: -1 }
  for (let g = -25; g <= 25; g += 1) {
    const pontos = pontuacaoAngulo(p, g, trocar)
    if (pontos > melhor.pontos) melhor = { grau: g, pontos }
  }
  const centro = melhor.grau
  for (let g = centro - 1; g <= centro + 1; g += 0.25) {
    const pontos = pontuacaoAngulo(p, g, trocar)
    if (pontos > melhor.pontos) melhor = { grau: g, pontos }
  }
  return melhor
}

// ── Resultado do Tesseract ───────────────────────────────────────────────────

// Confiança média (0–100) das palavras lidas, dando mais peso a palavras maiores
export function confiancaMedia(data) {
  const palavras = (data?.words || []).filter(w => /[\p{L}\p{N}]/u.test(w?.text || ''))
  if (palavras.length) {
    let soma = 0
    let peso = 0
    for (const w of palavras) {
      const n = (w.text.match(/[\p{L}\p{N}]/gu) || []).length
      soma += (w.confidence ?? 0) * n
      peso += n
    }
    return peso ? soma / peso : 0
  }
  const linhas = (data?.lines || []).filter(l => /[\p{L}\p{N}]/u.test(l?.text || ''))
  if (linhas.length) {
    let soma = 0
    let peso = 0
    for (const l of linhas) {
      const n = (l.text.match(/[\p{L}\p{N}]/gu) || []).length
      soma += (l.confidence ?? 0) * n
      peso += n
    }
    return peso ? soma / peso : 0
  }
  return data?.confidence ?? 0
}

// Junta o resultado do Tesseract em texto limpo. Descarta o que é claramente
// ruído: linhas sem pelo menos 2 letras/números, linhas cheias de símbolos
// (sombra/borda lidas como "|", "~", "©"...) e linhas de baixa confiança — linhas
// curtas com menos de 50 e longas com menos de 35.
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
      const semEspaco = l.texto.replace(/\s/g, '')
      const letras = (semEspaco.match(/[\p{L}\p{N}]/gu) || []).length
      if (letras < 2) return false
      if (letras / semEspaco.length < 0.6) return false   // mais símbolo que letra = ruído
      return l.confianca >= 50 || (l.confianca >= 35 && letras >= 12)
    })
    .map(l => l.texto)
    .join('\n')
}

// ── Leitor (Tesseract) ───────────────────────────────────────────────────────

// Um "worker" reaproveitado entre as várias leituras (carrega o idioma uma vez só).
// Se o modo worker falhar, cai no Tesseract.recognize simples.
async function criarLeitor(logger) {
  const T = window.Tesseract
  if (typeof T.createWorker === 'function') {
    try {
      const worker = await T.createWorker(IDIOMA, 1, { logger })
      return { ler: canvas => worker.recognize(canvas), encerrar: () => Promise.resolve(worker.terminate()).catch(() => {}) }
    } catch (e) {
      console.warn('[Escanear] modo worker falhou, usando leitura simples:', e)
    }
  }
  return { ler: canvas => T.recognize(canvas, IDIOMA, { logger }), encerrar: async () => {} }
}

// ── Principal ────────────────────────────────────────────────────────────────

// arquivo: File/Blob de imagem. aoProgresso({ etapa, progresso }) é opcional.
// Retorna { texto, confianca, giro, variante }:
//   texto      texto limpo ('' se não achou nada)
//   confianca  0–100 (média das palavras). Abaixo de CONFIANCA_MIN_INSERIR a
//              leitura é duvidosa — quem chama deve pedir confirmação.
//   giro       quantos graus a foto foi girada/endireitada para ler
//   variante   'sombra' (padrão) ou 'simples' (se a segunda tentativa foi melhor)
export async function lerTextoDaImagem(arquivo, aoProgresso) {
  const avisar = (etapa, progresso = 0) => aoProgresso?.({ etapa, progresso })
  avisar('preparando')

  const [original] = await Promise.all([carregarImagemOriginal(arquivo), carregarTesseract()])
  const comSombra = normalizar(original)

  const inicio = Date.now()
  const estourouTempo = () => Date.now() - inicio > TEMPO_MAX_TENTATIVAS

  let fase = 'lendo'
  const leitor = await criarLeitor(m => {
    if (!m?.status) return
    avisar(m.status === 'recognizing text' ? fase : m.status, m.progress || 0)
  })

  try {
    // Lê a imagem girada `giro` graus; amostra=true usa versão reduzida (rápida)
    const ler = async (base, giro, amostra) => {
      const canvas = girar(base, giro)
      const { data } = await leitor.ler(amostra ? reduzir(canvas, LADO_AMOSTRA) : canvas)
      return { data, confianca: confiancaMedia(data), giro }
    }

    // Quanto girar para endireitar, partindo de uma rotação base (0° ou 90°)
    const giroPara = base => {
      const girada = base === 0 ? comSombra : girar(comSombra, base)
      const angulo = melhorAngulo(pontosDeTinta(girada), false).grau
      return base - (Math.abs(angulo) >= 0.7 ? angulo : 0)   // só corrige se for inclinação perceptível
    }

    // 1) Texto na horizontal ou na vertical? (se estiver "de lado", começa girando 90°)
    const tinta = pontosDeTinta(comSombra)
    const horizontal = melhorAngulo(tinta, false)
    const vertical = melhorAngulo(tinta, true)
    const baseProvavel = vertical.pontos > horizontal.pontos * 1.25 ? 90 : 0
    const outraBase = baseProvavel === 0 ? 90 : 0

    // 2) Tenta direto a orientação mais provável, em resolução cheia
    fase = 'lendo'
    const giro1 = giroPara(baseProvavel)
    let melhor = await ler(comSombra, giro1, false)

    // 3) Confiança baixa: foto pode estar de cabeça para baixo ou do outro lado.
    //    Testa as demais orientações em resolução reduzida (rápido).
    if (melhor.confianca < CONFIANCA_BOA && !estourouTempo()) {
      avisar('orientacao')
      fase = 'orientacao'
      const giro2 = giroPara(outraBase)
      const candidatos = [giro1 + 180, giro2, giro2 + 180]
      let melhorAmostra = null
      for (const giro of candidatos) {
        const r = await ler(comSombra, giro, true)
        if (!melhorAmostra || r.confianca > melhorAmostra.confianca) melhorAmostra = r
        if (r.confianca >= CONFIANCA_BOA || estourouTempo()) break
      }
      // A amostra reduzida costuma dar confiança menor que a leitura cheia; então,
      // se ela já supera a leitura cheia atual, vale ler essa orientação em cheio.
      if (melhorAmostra && melhorAmostra.confianca > melhor.confianca) {
        fase = 'lendo'
        const cheia = await ler(comSombra, melhorAmostra.giro, false)
        if (cheia.confianca > melhor.confianca) melhor = cheia
      }
    }

    // 4) Ainda duvidoso: tenta a variante SEM correção de sombra (em fotos de
    //    superfícies texturizadas ou muito escuras, a correção pode atrapalhar)
    let variante = 'sombra'
    if (melhor.confianca < CONFIANCA_MIN_INSERIR && !estourouTempo()) {
      fase = 'lendo'
      const simples = normalizar(original, { sombra: false })
      const alternativa = await ler(simples, melhor.giro, false)
      if (alternativa.confianca > melhor.confianca) { melhor = alternativa; variante = 'simples' }
    }

    // Registro para diagnóstico (F12 → Console)
    console.debug('[Escanear] confiança:', Math.round(melhor.confianca), '| giro:', Math.round(melhor.giro), '° | variante:', variante,
      '| linhas:', (melhor.data?.lines || []).map(l => ({ texto: String(l.text || '').trim(), confianca: Math.round(l.confidence ?? 0) })))

    return { texto: limparTexto(melhor.data), confianca: melhor.confianca, giro: melhor.giro, variante }
  } finally {
    await leitor.encerrar()
  }
}
