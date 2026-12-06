// Imagem do FCA no formato de "ficha", com as MESMAS CORES do restante do app
// (fundo escuro, cartões #181c25, destaque âmbar do FCA, fontes IBM Plex):
//
//   ┌──────────────────────────────────┬─────────┐
//   │ FCA – NOME DO EQUIPAMENTO        │  DATA   │
//   ╞══════════════════════════════════╧═════════╡  ← faixa âmbar
//   │▌FATO OBSERVADO                             │
//   │  texto…                                    │
//   │▌POSSÍVEIS CAUSAS    │▌MÉTODO DE VERIFICAÇÃO│  seções curtas ficam
//   │  texto…             │  texto…              │  lado a lado
//   │▌EVIDÊNCIAS FOTOGRÁFICAS                    │
//   │  [foto] [foto] [foto]  ← 3 por linha,      │
//   │  1. legenda …            legenda numerada  │
//   └────────────────────────────────────────────┘
//
// SEMPRE UM ÚNICO ARQUIVO. Se o conteúdo for grande, em vez de uma tira
// vertical comprida ele continua numa NOVA COLUNA ao lado (da esquerda para a
// direita), com as colunas equilibradas na mesma altura:
//
//   ┌────────┬────────┬────────┐
//   │ coluna │ coluna │ coluna │   → um PNG só, em formato paisagem
//   │   1    │   2    │   3    │
//   └────────┴────────┴────────┘
//
// NÃO mostra o nome de quem preencheu o FCA nem de quem validou — só o
// equipamento e a data.

import { canvasesParaArquivos, carregarImagem } from './geradorImagem'

const LARGURA = 1080            // largura de cada coluna
const MARGEM = 32
const UTIL = LARGURA - MARGEM * 2
const ALTURA_COLUNA = 1800      // altura-alvo de cada coluna (proporção ≈ 3:5)
const TOLERANCIA = 1.12         // até 12% mais alta ainda cabe numa coluna só
const AREA_MAX = 14_000_000     // limite de pixels do canvas (celulares travam acima disso)
const DIM_MAX = 16000           // limite de largura/altura do canvas

const SANS = '"IBM Plex Sans", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
const MONO = '"IBM Plex Mono", "Cascadia Mono", Consolas, "Courier New", monospace'

// Mesmas cores de src/estilos/global.css
const COR = {
  fundo: '#0f1117',
  card: '#181c25',
  barra: '#232b3a',       // --cor-fundo-4 (barra de título)
  borda: '#2a3040',
  ambar: '#f0a500',
  texto: '#d4dbe8',
  label: '#8a95aa',
  apagado: '#5c6680',
  verde: '#2ecc71',
  vermelho: '#e05050',
  fundoFoto: '#14171f',
}

// Medidas dos quadros
const ALT_CAB = 46          // altura da barra de título
const PAD_V = 11            // respiro acima/abaixo do conteúdo
const PAD_H = 22            // respiro lateral
const ALT_LINHA = 35        // altura de uma linha de texto
const PX_TEXTO = 26
const PX_TITULO = 23
const RAIO = 8
const ESPACO = 14           // espaço entre quadros
const FOLGA_FOTOS = 14
const LINHAS_MAX_LADO_A_LADO = 5   // seção só vai "lado a lado" se couber em até 5 linhas

// ── Texto ────────────────────────────────────────────────────────────────────

function fonte(px, negrito, mono = false) {
  return `${negrito ? 700 : 400} ${px}px ${mono ? MONO : SANS}`
}

let _ctxMedir
function medir(texto, px, negrito, mono = false) {
  if (!_ctxMedir) _ctxMedir = document.createElement('canvas').getContext('2d')
  _ctxMedir.font = fonte(px, negrito, mono)
  return _ctxMedir.measureText(texto).width
}

// Corta com "…" se não couber
function ajustar(texto, px, largura, negrito, mono = false) {
  let t = String(texto ?? '')
  if (medir(t, px, negrito, mono) <= largura) return t
  while (t.length > 1 && medir(t + '…', px, negrito, mono) > largura) t = t.slice(0, -1)
  return t + '…'
}

// Quebra em linhas que cabem na largura (respeita as quebras de linha digitadas)
function quebrarTexto(texto, largura, px, negrito = false) {
  const linhas = []
  for (const paragrafo of String(texto ?? '').split(/\r?\n/)) {
    const palavras = paragrafo.split(/\s+/).filter(Boolean)
    if (palavras.length === 0) { linhas.push(''); continue }
    let atual = ''
    for (const palavra of palavras) {
      const tentativa = atual ? `${atual} ${palavra}` : palavra
      if (medir(tentativa, px, negrito) <= largura) { atual = tentativa; continue }
      if (atual) linhas.push(atual)
      if (medir(palavra, px, negrito) <= largura) { atual = palavra; continue }
      // palavra maior que a linha inteira (ex.: endereço longo): quebra por caractere
      let pedaco = ''
      for (const ch of Array.from(palavra)) {
        if (pedaco && medir(pedaco + ch, px, negrito) > largura) { linhas.push(pedaco); pedaco = ch }
        else pedaco += ch
      }
      atual = pedaco
    }
    linhas.push(atual)
  }
  return linhas
}

// ── Desenho ──────────────────────────────────────────────────────────────────

function caminhoArredondado(ctx, x, y, w, h, r, { topo = true, base = true } = {}) {
  const rt = topo ? Math.min(r, w / 2, h / 2) : 0
  const rb = base ? Math.min(r, w / 2, h / 2) : 0
  ctx.beginPath()
  ctx.moveTo(x + rt, y)
  ctx.lineTo(x + w - rt, y)
  if (rt) ctx.arcTo(x + w, y, x + w, y + rt, rt); else ctx.lineTo(x + w, y)
  ctx.lineTo(x + w, y + h - rb)
  if (rb) ctx.arcTo(x + w, y + h, x + w - rb, y + h, rb); else ctx.lineTo(x + w, y + h)
  ctx.lineTo(x + rb, y + h)
  if (rb) ctx.arcTo(x, y + h, x, y + h - rb, rb); else ctx.lineTo(x, y + h)
  ctx.lineTo(x, y + rt)
  if (rt) ctx.arcTo(x, y, x + rt, y, rt); else ctx.lineTo(x, y)
  ctx.closePath()
}

// Quadro no estilo dos cartões do app: fundo #181c25, borda #2a3040, faixa âmbar
// na esquerda e barra de título mais clara com o título em âmbar.
function desenharQuadro(ctx, x, y, w, h, titulo, linhas) {
  ctx.fillStyle = COR.card
  caminhoArredondado(ctx, x, y, w, h, RAIO)
  ctx.fill()

  // barra de título
  ctx.fillStyle = COR.barra
  caminhoArredondado(ctx, x, y, w, ALT_CAB, RAIO, { base: false })
  ctx.fill()

  // faixa âmbar na lateral esquerda (como .card-fca do app)
  ctx.save()
  caminhoArredondado(ctx, x, y, w, h, RAIO)
  ctx.clip()
  ctx.fillStyle = COR.ambar
  ctx.fillRect(x, y, 5, h)
  ctx.restore()

  // borda do quadro
  ctx.strokeStyle = COR.borda
  ctx.lineWidth = 2
  caminhoArredondado(ctx, x + 1, y + 1, w - 2, h - 2, RAIO)
  ctx.stroke()

  // título em maiúsculas, fonte mono, âmbar
  ctx.fillStyle = COR.ambar
  ctx.font = fonte(PX_TITULO, true, true)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  const textoTitulo = titulo.toUpperCase()
  ctx.fillText(ajustar(textoTitulo, PX_TITULO, w - PAD_H * 2 - 6, true, true), x + PAD_H + 6, y + ALT_CAB / 2 + 1)

  let cy = y + ALT_CAB + PAD_V
  for (const linha of linhas) {
    linha.desenhar(ctx, x + PAD_H + 6, cy, w - PAD_H * 2 - 6)
    cy += linha.h
  }
}

function alturaQuadro(linhas) {
  return ALT_CAB + PAD_V * 2 + linhas.reduce((s, l) => s + l.h, 0)
}

// Linhas de texto de uma seção. Lista com 2+ itens ganha marcadores "•" âmbar;
// com 1 item (ou texto corrido) vira parágrafo simples.
function linhasDaSecao(secao, larguraQuadro) {
  const larguraTexto = larguraQuadro - PAD_H * 2 - 6
  const linhas = []
  const textoLinha = (texto, recuo, marcador) => ({
    h: ALT_LINHA,
    desenhar(ctx, x, y) {
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      if (marcador) {
        ctx.font = fonte(PX_TEXTO, true)
        ctx.fillStyle = COR.ambar
        ctx.fillText('•', x + 2, y + ALT_LINHA / 2)
      }
      ctx.font = fonte(PX_TEXTO, false)
      ctx.fillStyle = COR.texto
      ctx.fillText(texto, x + recuo, y + ALT_LINHA / 2)
    },
  })

  if (secao.tipo === 'lista' && secao.itens.length > 1) {
    const recuo = 26
    for (const item of secao.itens) {
      quebrarTexto(item, larguraTexto - recuo, PX_TEXTO).forEach((t, i) => linhas.push(textoLinha(t, recuo, i === 0)))
    }
  } else {
    for (const item of secao.itens) {
      quebrarTexto(item, larguraTexto, PX_TEXTO).forEach(t => linhas.push(textoLinha(t, 0, false)))
    }
  }
  return linhas
}

// Foto preenchendo a caixa. Se o corte perderia muito da imagem (foto muito alta
// numa caixa deitada), mostra inteira sobre fundo neutro.
function desenharFoto(ctx, img, x, y, w, h) {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x, y, w, h)
  ctx.clip()
  ctx.fillStyle = COR.fundoFoto
  ctx.fillRect(x, y, w, h)
  if (!img) {
    ctx.fillStyle = COR.apagado
    ctx.font = fonte(22, false)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('Foto indisponível', x + w / 2, y + h / 2)
  } else {
    const cobrir = Math.max(w / img.width, h / img.height)
    const visivel = (w * h) / (img.width * cobrir * img.height * cobrir)
    const r = visivel >= 0.55 ? cobrir : Math.min(w / img.width, h / img.height)
    const dw = img.width * r
    const dh = img.height * r
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
  }
  ctx.restore()
}

// Linhas de fotos (3 por linha; 1–2 fotos usam caixas maiores)
function linhasDeFotos(fotos, larguraQuadro) {
  const colunas = fotos.length >= 3 ? 3 : 2
  const larguraUtil = larguraQuadro - PAD_H * 2 - 6
  const larguraCelula = (larguraUtil - FOLGA_FOTOS * (colunas - 1)) / colunas
  const alturaFoto = Math.round(larguraCelula * 0.75)
  const PX_LEGENDA = 21
  const ALT_LEGENDA = 28

  const linhas = []
  for (let i = 0; i < fotos.length; i += colunas) {
    const grupo = fotos.slice(i, i + colunas).map((f, k) => {
      const numero = i + k + 1
      const legenda = f.legenda ? `${numero}. ${f.legenda}` : `Foto ${numero}`
      return { ...f, linhasLegenda: quebrarTexto(legenda, larguraCelula - 22, PX_LEGENDA, true) }
    })
    const alturaLegenda = Math.max(...grupo.map(g => g.linhasLegenda.length)) * ALT_LEGENDA + 16
    // 1 foto sozinha fica centralizada
    const deslocamento = grupo.length === 1 ? (larguraUtil - larguraCelula) / 2 : 0

    linhas.push({
      h: alturaFoto + alturaLegenda + FOLGA_FOTOS,
      desenhar(ctx, x, y) {
        grupo.forEach((g, col) => {
          const cx = x + deslocamento + col * (larguraCelula + FOLGA_FOTOS)
          desenharFoto(ctx, g.img, cx, y, larguraCelula, alturaFoto)
          // barra de legenda colada na foto
          ctx.fillStyle = COR.barra
          ctx.fillRect(cx, y + alturaFoto, larguraCelula, alturaLegenda)
          // moldura da foto + legenda
          ctx.strokeStyle = COR.borda
          ctx.lineWidth = 2
          ctx.strokeRect(cx + 1, y + 1, larguraCelula - 2, alturaFoto + alturaLegenda - 2)
          ctx.fillStyle = COR.texto
          ctx.font = fonte(PX_LEGENDA, true)
          ctx.textAlign = 'left'
          ctx.textBaseline = 'middle'
          g.linhasLegenda.forEach((t, k) => ctx.fillText(t, cx + 11, y + alturaFoto + 8 + ALT_LEGENDA / 2 + k * ALT_LEGENDA))
        })
      },
    })
  }
  return linhas
}

// ── Layout e paginação em colunas ────────────────────────────────────────────

const ALT_CABECALHO = 104
const LARGURA_DATA = 290
const ALT_FAIXA_CONTINUACAO = 64

function desenharCabecalho(ctx, y, titulo, data) {
  ctx.fillStyle = COR.card
  caminhoArredondado(ctx, MARGEM, y, UTIL, ALT_CABECALHO, 12)
  ctx.fill()

  // faixa âmbar na base do cabeçalho (como nas outras imagens do app)
  ctx.save()
  caminhoArredondado(ctx, MARGEM, y, UTIL, ALT_CABECALHO, 12)
  ctx.clip()
  ctx.fillStyle = COR.ambar
  ctx.fillRect(MARGEM, y + ALT_CABECALHO - 6, UTIL, 6)
  ctx.restore()

  ctx.strokeStyle = COR.borda
  ctx.lineWidth = 2
  caminhoArredondado(ctx, MARGEM + 1, y + 1, UTIL - 2, ALT_CABECALHO - 2, 12)
  ctx.stroke()

  // título: equipamento em âmbar, mono, reduz a fonte se for comprido
  const larguraTitulo = UTIL - LARGURA_DATA - 56
  let px = 50
  while (px > 28 && medir(titulo, px, true, true) > larguraTitulo) px -= 2
  ctx.fillStyle = COR.ambar
  ctx.font = fonte(px, true, true)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(ajustar(titulo, px, larguraTitulo, true, true), MARGEM + 28, y + (ALT_CABECALHO - 6) / 2 + 2)

  // separador + bloco da data
  const dx = MARGEM + UTIL - LARGURA_DATA
  ctx.strokeStyle = COR.borda
  ctx.beginPath()
  ctx.moveTo(dx, y + 18)
  ctx.lineTo(dx, y + ALT_CABECALHO - 24)
  ctx.stroke()
  ctx.textAlign = 'center'
  ctx.fillStyle = COR.label
  ctx.font = fonte(20, true, true)
  ctx.fillText('DATA', dx + LARGURA_DATA / 2, y + 30)
  ctx.fillStyle = COR.texto
  ctx.font = fonte(34, true, true)
  ctx.fillText(data, dx + LARGURA_DATA / 2, y + 62)
  ctx.textAlign = 'left'
}

function desenharFaixaContinuacao(ctx, y, titulo) {
  const h = ALT_FAIXA_CONTINUACAO - 12
  ctx.fillStyle = COR.card
  caminhoArredondado(ctx, MARGEM, y, UTIL, h, 10)
  ctx.fill()
  ctx.strokeStyle = COR.borda
  ctx.lineWidth = 2
  caminhoArredondado(ctx, MARGEM + 1, y + 1, UTIL - 2, h - 2, 10)
  ctx.stroke()
  ctx.save()
  caminhoArredondado(ctx, MARGEM, y, UTIL, h, 10)
  ctx.clip()
  ctx.fillStyle = COR.ambar
  ctx.fillRect(MARGEM, y + h - 4, UTIL, 4)
  ctx.restore()
  ctx.fillStyle = COR.ambar
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.font = fonte(26, true, true)
  ctx.fillText(ajustar(`${titulo} · CONTINUAÇÃO`, 26, UTIL - 56, true, true), MARGEM + 28, y + h / 2 - 1)
}

class Layout {
  constructor(limite, tituloContinuacao) {
    this.limite = limite
    this.tituloContinuacao = tituloContinuacao
    this.paginas = []
    this.atual = { itens: [], y: MARGEM, fim: MARGEM, conteudo: 0 }
  }
  novaPagina() {
    this.paginas.push(this.atual)
    this.atual = { itens: [], y: MARGEM, fim: MARGEM, conteudo: 0 }
    const t = this.tituloContinuacao
    this.colocar(ALT_FAIXA_CONTINUACAO, (ctx, y) => desenharFaixaContinuacao(ctx, y, t), false)
  }
  colocar(h, desenhar, ehConteudo = true) {
    if (ehConteudo && this.atual.conteudo > 0 && this.atual.y + h > this.limite) this.novaPagina()
    this.atual.itens.push({ y: this.atual.y, h, desenhar })
    this.atual.y += h
    this.atual.fim = this.atual.y
    if (ehConteudo) this.atual.conteudo++
  }
  espaco(h) { this.atual.y += h }

  // Quadro que pode atravessar colunas (divide por linhas; repete o título com "(cont.)")
  quadro(titulo, linhas) {
    let i = 0
    let primeiro = true
    while (i < linhas.length) {
      const cab = primeiro ? titulo : `${titulo} (cont.)`
      const livre = this.limite - this.atual.y - (ALT_CAB + PAD_V * 2)
      let n = 0
      let soma = 0
      while (i + n < linhas.length && soma + linhas[i + n].h <= livre) { soma += linhas[i + n].h; n++ }
      // não deixa o título sozinho no fim de uma coluna: precisa de pelo menos 2 linhas
      const minimo = Math.min(2, linhas.length - i)
      if (n < minimo && this.atual.conteudo > 0) { this.novaPagina(); continue }
      if (n === 0) n = 1
      const parte = linhas.slice(i, i + n)
      const h = alturaQuadro(parte)
      this.colocar(h, (ctx, y) => desenharQuadro(ctx, MARGEM, y, UTIL, h, cab, parte))
      this.espaco(ESPACO)
      i += n
      primeiro = false
    }
  }

  // Dois quadros lado a lado, com a mesma altura (não atravessa colunas)
  quadroDuplo(secaoA, secaoB) {
    const gap = ESPACO
    const w = (UTIL - gap) / 2
    const la = linhasDaSecao(secaoA, w)
    const lb = linhasDaSecao(secaoB, w)
    const h = Math.max(alturaQuadro(la), alturaQuadro(lb))
    this.colocar(h, (ctx, y) => {
      desenharQuadro(ctx, MARGEM, y, w, h, secaoA.titulo, la)
      desenharQuadro(ctx, MARGEM + w + gap, y, w, h, secaoB.titulo, lb)
    })
    this.espaco(ESPACO)
  }

  finalizar() {
    this.paginas.push(this.atual)
    return this.paginas
  }
}

function dataHoraBR(ts) {
  if (!ts) return ''
  const d = new Date(ts)
  return `${d.toLocaleDateString('pt-BR')} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
}

// Monta toda a ficha num Layout (limite = altura útil de cada coluna)
function montarLayout(fca, fotos, limite) {
  const titulo = `FCA – ${String(fca.equipamento || '—').toUpperCase()}`
  const data = fca.criado_em ? new Date(fca.criado_em).toLocaleDateString('pt-BR') : '—'
  const layout = new Layout(limite, titulo)

  layout.colocar(ALT_CABECALHO, (ctx, y) => desenharCabecalho(ctx, y, titulo, data), false)
  layout.espaco(ESPACO + 2)

  const limpar = v => (Array.isArray(v) ? v : [v]).map(i => String(i ?? '').trim()).filter(Boolean)
  const secao = (chave, titulo, tipo) => ({ chave, titulo, tipo, itens: limpar(fca[chave]) })
  const fato = secao('fato', 'Fato observado', 'texto')
  const meio = [
    secao('causas', 'Possíveis causas', 'lista'),
    secao('acoes_verificacao', 'Método de verificação', 'lista'),
    secao('acao_corretiva', 'Ação corretiva', 'lista'),
    secao('acoes_futuras', 'Ações futuras/preventivas', 'lista'),
  ].filter(s => s.itens.length > 0)
  const resultado = secao('resultado', 'Resultado', 'texto')

  const larguraMeia = (UTIL - ESPACO) / 2
  const curta = s => linhasDaSecao(s, larguraMeia).length <= LINHAS_MAX_LADO_A_LADO

  if (fato.itens.length) layout.quadro(fato.titulo, linhasDaSecao(fato, UTIL))

  // Seções do meio: duas curtas seguidas ficam lado a lado
  for (let i = 0; i < meio.length; i++) {
    const a = meio[i]
    const b = meio[i + 1]
    if (b && curta(a) && curta(b)) { layout.quadroDuplo(a, b); i++ }
    else layout.quadro(a.titulo, linhasDaSecao(a, UTIL))
  }

  if (resultado.itens.length) layout.quadro(resultado.titulo, linhasDaSecao(resultado, UTIL))

  if (fotos.length) layout.quadro('Evidências fotográficas', linhasDeFotos(fotos, UTIL))

  if (fca.validacao_tipo) {
    const aprovado = fca.validacao_tipo === 'aprovado'
    const cor = aprovado ? COR.verde : COR.vermelho
    const fundo = aprovado ? 'rgba(46, 204, 113, 0.14)' : 'rgba(224, 80, 80, 0.14)'
    const contorno = aprovado ? 'rgba(46, 204, 113, 0.45)' : 'rgba(224, 80, 80, 0.45)'
    const rotulo = aprovado ? 'APROVADO' : 'REPROVADO'
    const quando = dataHoraBR(fca.validacao_em)   // sem o nome de quem validou
    layout.quadro('Retorno da Produção', [{
      h: 52,
      desenhar(ctx, x, y) {
        ctx.font = fonte(24, true, true)
        const larguraPilula = ctx.measureText(rotulo).width + 40
        ctx.fillStyle = fundo
        caminhoArredondado(ctx, x, y + 4, larguraPilula, 40, 8)
        ctx.fill()
        ctx.strokeStyle = contorno
        ctx.lineWidth = 2
        caminhoArredondado(ctx, x + 1, y + 5, larguraPilula - 2, 38, 8)
        ctx.stroke()
        ctx.fillStyle = cor
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        ctx.fillText(rotulo, x + 20, y + 25)
        if (quando) {
          ctx.font = fonte(24, false)
          ctx.fillStyle = COR.label
          ctx.fillText(quando, x + larguraPilula + 18, y + 25)
        }
      },
    }])
  }

  return layout.finalizar()
}

// Tenta numa coluna só; se ficar comprida demais, divide em N colunas com
// alturas parecidas (cada uma ≤ ~ALTURA_COLUNA), para o arquivo final ficar
// como um retângulo e nunca como uma tira vertical.
function paginarEmColunas(fca, fotos) {
  const unica = montarLayout(fca, fotos, Infinity)
  const altura = unica[0].fim
  if (altura <= ALTURA_COLUNA * TOLERANCIA) return unica

  const n = Math.ceil(altura / ALTURA_COLUNA)
  let limite = Math.ceil(altura / n) + 60
  let paginas = montarLayout(fca, fotos, limite)
  // as linhas têm altura "em degraus": aumenta o limite aos poucos até caber em N colunas
  for (let tentativa = 0; paginas.length > n && tentativa < 120; tentativa++) {
    limite += 40
    paginas = montarLayout(fca, fotos, limite)
  }
  return paginas
}

// Desenha todas as colunas, lado a lado, num ÚNICO canvas
function renderizar(colunas) {
  const n = colunas.length
  const alturaTotal = Math.ceil(Math.max(...colunas.map(c => c.fim))) + MARGEM
  const larguraTotal = n * LARGURA

  // Canvas grande demais trava no celular: reduz a escala proporcionalmente
  let escala = 1
  if (larguraTotal * alturaTotal > AREA_MAX) escala = Math.sqrt(AREA_MAX / (larguraTotal * alturaTotal))
  if (larguraTotal * escala > DIM_MAX) escala = DIM_MAX / larguraTotal

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.floor(larguraTotal * escala))
  canvas.height = Math.max(1, Math.floor(alturaTotal * escala))
  const ctx = canvas.getContext('2d')
  ctx.scale(escala, escala)

  ctx.fillStyle = COR.fundo
  ctx.fillRect(0, 0, larguraTotal, alturaTotal)

  colunas.forEach((coluna, i) => {
    ctx.save()
    ctx.translate(i * LARGURA, 0)
    for (const item of coluna.itens) item.desenhar(ctx, item.y)

    // "continua ›" no pé de cada coluna que tem outra depois
    if (i < n - 1) {
      ctx.fillStyle = COR.apagado
      ctx.font = fonte(20, true, true)
      ctx.textAlign = 'right'
      ctx.textBaseline = 'middle'
      ctx.fillText('CONTINUA ›', LARGURA - MARGEM, alturaTotal - 16)
      ctx.textAlign = 'left'
    }
    ctx.restore()

    // linha divisória entre colunas
    if (i > 0) {
      ctx.strokeStyle = COR.borda
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(i * LARGURA, MARGEM)
      ctx.lineTo(i * LARGURA, alturaTotal - MARGEM)
      ctx.stroke()
    }
  })
  return canvas
}

// ── Público ──────────────────────────────────────────────────────────────────

// Carrega as fontes do app (IBM Plex) antes de medir/desenhar, para a imagem
// ter o mesmo visual da tela. Se não carregarem (sem internet), usa as de reserva.
async function carregarFontes() {
  if (typeof document === 'undefined' || !document.fonts?.load) return
  const pedidos = [
    '400 26px "IBM Plex Sans"', '700 26px "IBM Plex Sans"',
    '700 26px "IBM Plex Mono"', '400 26px "IBM Plex Mono"',
  ].map(f => document.fonts.load(f).catch(() => null))
  await Promise.race([Promise.all(pedidos), new Promise(r => setTimeout(r, 1500))])
}

// Monta a imagem (um único canvas) do FCA — separado do download para poder testar.
// Retorna { canvases: [canvas] } (sempre 1 item) e `colunas` (quantas colunas lado a lado).
export async function montarImagensFCA(fca) {
  const { urlParaBase64 } = await import('./geradorPDF')
  await carregarFontes()

  const lista = (fca.fotos || []).filter(f => f?.url)
  const fotos = await Promise.all(lista.map(async f => ({
    img: await carregarImagem(urlParaBase64, f.url),
    legenda: String(f.legenda || '').trim(),
  })))

  const colunas = paginarEmColunas(fca, fotos)
  return { canvases: [renderizar(colunas)], colunas: colunas.length }
}

// Gera o arquivo PNG do FCA (SEMPRE um único arquivo)
export async function gerarArquivosImagemFCA(fca) {
  const { canvases } = await montarImagensFCA(fca)
  const slug = String(fca.equipamento || 'fca')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'fca'
  const dia = fca.criado_em ? new Date(fca.criado_em).toISOString().slice(0, 10) : 'sem_data'
  return canvasesParaArquivos(canvases, `fca_${slug}_${dia}`)
}
