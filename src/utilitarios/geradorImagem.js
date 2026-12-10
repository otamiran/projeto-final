// Gera IMAGENS (PNG/JPG) dos relatórios, para compartilhar por WhatsApp etc.
//
// Não usa biblioteca nenhuma: desenha direto num <canvas>, no mesmo padrão
// visual do PDF (fundo escuro, faixa âmbar, cartões por ocorrência/atividade).
//
// Duas entradas:
//  - gerarImagem(relatorio)  → relatório de turno (Abertos / Histórico),
//                              com fotos e retorno da Produção, igual ao PDF.
//  - gerarImagemTexto({...}) → relatório que já existe como TEXTO de WhatsApp
//                              (Ronda e Manutenção em andamento).
//
// Se o conteúdo for muito longo, é dividido em várias imagens (cada uma com
// no máximo ALTURA_MAX_PAGINA px) — o canvas de alguns celulares tem limite.

const LARGURA = 900
const MARGEM = 40
const UTIL = LARGURA - MARGEM * 2
const ALTURA_MAX_PAGINA = 5400
const RODAPE = 64

const FAMILIA = '"Segoe UI", Roboto, "Helvetica Neue", Arial, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif'

const COR = {
  fundo: '#0f1117',
  card: '#181c25',
  borda: '#2a3040',
  ambar: '#f0a500',
  titulo: '#d4dbe8',
  texto: '#c8d2e1',
  rotulo: '#646e82',
  apagado: '#8a95aa',
  laranja: '#e05c2a',
  azul: '#4a90e2',
  vermelho: '#e05050',
  verde: '#2ecc71',
  roxo: '#b07fe0',
}

const COR_STATUS = {
  Concluída: COR.verde,
  'Em andamento': COR.azul,
  Pendente: COR.vermelho,
}

// ── Medição e quebra de texto ────────────────────────────────────────────────

let _ctxMedir
function ctxMedir() {
  if (!_ctxMedir) _ctxMedir = document.createElement('canvas').getContext('2d')
  return _ctxMedir
}

function fonte(px, negrito) {
  return `${negrito ? 700 : 400} ${px}px ${FAMILIA}`
}

function medir(texto, px, negrito) {
  const c = ctxMedir()
  c.font = fonte(px, negrito)
  return c.measureText(texto).width
}

// Corta com "…" se não couber na largura
function ajustar(texto, px, largura, negrito) {
  let t = String(texto ?? '')
  if (medir(t, px, negrito) <= largura) return t
  while (t.length > 1 && medir(t + '…', px, negrito) > largura) t = t.slice(0, -1)
  return t + '…'
}

// runs = [{ t: 'texto', b: negrito? }] → lista de linhas (cada linha = lista de runs)
function quebrar(runs, largura, px) {
  const tokens = []
  runs.forEach(r => String(r.t).split(/(\s+)/).forEach(p => {
    if (p !== '') tokens.push({ t: p, b: !!r.b, esp: /^\s+$/.test(p) })
  }))

  const linhas = []
  let atual = []
  let w = 0
  const fecharLinha = () => {
    while (atual.length && atual[atual.length - 1].esp) atual.pop()
    linhas.push(atual)
    atual = []
    w = 0
  }

  for (const tk of tokens) {
    const tw = medir(tk.t, px, tk.b)
    if (tk.esp) {
      if (atual.length) { atual.push(tk); w += tw }   // ignora espaço no início da linha
      continue
    }
    if (w + tw <= largura) { atual.push(tk); w += tw; continue }
    if (atual.length) fecharLinha()
    if (tw <= largura) { atual.push(tk); w = tw; continue }

    // palavra maior que a linha inteira (ex.: URL longa): quebra por caractere
    let pedaco = ''
    for (const ch of Array.from(tk.t)) {
      if (pedaco && medir(pedaco + ch, px, tk.b) > largura) {
        atual.push({ t: pedaco, b: tk.b })
        fecharLinha()
        pedaco = ch
      } else {
        pedaco += ch
      }
    }
    atual.push({ t: pedaco, b: tk.b })
    w = medir(pedaco, px, tk.b)
  }
  if (atual.length || linhas.length === 0) fecharLinha()
  return linhas
}

// Texto simples (respeita quebras de linha digitadas pelo usuário)
function quebrarParagrafos(texto, largura, px, negrito = false) {
  return String(texto ?? '').split(/\r?\n/).flatMap(p => quebrar([{ t: p, b: negrito }], largura, px))
}

// "*negrito*" no estilo WhatsApp → runs
function runsDeTexto(s) {
  return s.split(/(\*[^*\n]+\*)/).filter(Boolean).map(parte =>
    /^\*[^*\n]+\*$/.test(parte) ? { t: parte.slice(1, -1), b: true } : { t: parte, b: false }
  )
}

function desenharRuns(ctx, linha, x, yCentro, px, cor, corNegrito) {
  let cx = x
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  for (const tk of linha) {
    ctx.font = fonte(px, tk.b)
    ctx.fillStyle = tk.b && corNegrito ? corNegrito : cor
    ctx.fillText(tk.t, cx, yCentro)
    cx += ctx.measureText(tk.t).width
  }
}

function retanguloArredondado(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

// ── Blocos (cada bloco é uma "fatia" desenhável; a paginação corta entre eles) ──
// bloco = { h, draw(ctx, y) | null, manter?, secao? }
//   manter: espaço extra que precisa caber junto (evita título solto no fim da imagem)
//   secao:  contexto de seção (repetido como "(cont.)" ao virar a imagem); null limpa

function blocoEspaco(h) {
  return { h, draw: null }
}

function blocoSeparador() {
  return {
    h: 30,
    draw(ctx, y) {
      ctx.strokeStyle = COR.borda
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(MARGEM, y + 15)
      ctx.lineTo(MARGEM + UTIL, y + 15)
      ctx.stroke()
    },
  }
}

function blocoCabecalho(titulo, subtitulo, logo) {
  const H = 150
  return {
    h: H,
    secao: null,
    draw(ctx, y) {
      ctx.fillStyle = COR.card
      ctx.fillRect(0, y, LARGURA, H)
      ctx.fillStyle = COR.ambar
      ctx.fillRect(0, y + H - 6, LARGURA, 6)

      const caixa = 88
      let x = MARGEM
      if (logo) {
        const r = Math.min(caixa / logo.width, caixa / logo.height)
        const lw = logo.width * r
        const lh = logo.height * r
        ctx.drawImage(logo, MARGEM + (caixa - lw) / 2, y + 30 + (caixa - lh) / 2, lw, lh)
        x = MARGEM + caixa + 24
      }
      const disp = LARGURA - MARGEM - x
      let px = 38
      while (px > 24 && medir(titulo, px, true) > disp) px -= 2

      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillStyle = COR.ambar
      ctx.font = fonte(px, true)
      ctx.fillText(ajustar(titulo, px, disp, true), x, y + 56)
      ctx.fillStyle = COR.apagado
      ctx.font = fonte(24, false)
      ctx.fillText(ajustar(subtitulo, 24, disp, false), x, y + 102)
    },
  }
}

function blocoResumo(celulas) {
  const H = 112
  return {
    h: H + 16,
    draw(ctx, y) {
      ctx.fillStyle = COR.card
      retanguloArredondado(ctx, MARGEM, y, UTIL, H, 10)
      ctx.fill()
      const colW = UTIL / celulas.length
      celulas.forEach((cel, i) => {
        const x = MARGEM + i * colW
        if (i > 0) {
          ctx.strokeStyle = COR.borda
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(x, y + 16)
          ctx.lineTo(x, y + H - 16)
          ctx.stroke()
        }
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.font = fonte(20, false)
        ctx.fillStyle = COR.rotulo
        ctx.fillText(cel.rotulo, x + colW / 2, y + 34)
        ctx.font = fonte(30, true)
        ctx.fillStyle = COR.titulo
        ctx.fillText(ajustar(cel.valor, 30, colW - 20, true), x + colW / 2, y + 74)
      })
      ctx.textAlign = 'left'
    },
  }
}

function blocoTitulo(texto, cor, continuacao = false) {
  const t = continuacao ? `${texto}  (cont.)` : texto
  const bloco = {
    h: 70,
    manter: 260,
    draw(ctx, y) {
      ctx.fillStyle = cor
      retanguloArredondado(ctx, MARGEM, y + 6, UTIL, 54, 8)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.font = fonte(26, true)
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillText(ajustar(t, 26, UTIL - 40, true), MARGEM + 20, y + 34)
    },
  }
  if (!continuacao) bloco.secao = { texto, cor }
  return bloco
}

function blocoCartao(texto, corBarra, direita, corDireita) {
  return {
    h: 78,
    manter: 260,
    draw(ctx, y) {
      ctx.save()
      ctx.fillStyle = COR.card
      retanguloArredondado(ctx, MARGEM, y + 8, UTIL, 58, 8)
      ctx.fill()
      ctx.clip()
      ctx.fillStyle = corBarra
      ctx.fillRect(MARGEM, y + 8, 10, 58)
      ctx.restore()

      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.fillStyle = COR.titulo
      ctx.font = fonte(28, true)
      ctx.fillText(texto, MARGEM + 30, y + 37)
      if (direita) {
        ctx.textAlign = 'right'
        ctx.fillStyle = corDireita || COR.apagado
        ctx.font = fonte(24, true)
        ctx.fillText(direita, MARGEM + UTIL - 20, y + 37)
        ctx.textAlign = 'left'
      }
    },
  }
}

// "Rótulo:  valor" — o valor quebra em várias linhas se for longo
function blocosCampo(rotulo, valor) {
  const px = 28
  const lh = 40
  const rotuloW = 210
  const x0 = MARGEM + 16
  const larguraValor = UTIL - 16 - rotuloW - 8
  const linhas = quebrarParagrafos(valor || '—', larguraValor, px)
  return linhas.map((linha, i) => ({
    h: lh,
    draw(ctx, y) {
      if (i === 0) {
        ctx.textBaseline = 'middle'
        ctx.textAlign = 'left'
        ctx.font = fonte(24, true)
        ctx.fillStyle = COR.rotulo
        ctx.fillText(rotulo + ':', x0, y + lh / 2)
      }
      desenharRuns(ctx, linha, x0 + rotuloW, y + lh / 2, px, COR.texto)
    },
  }))
}

function blocosFotos(dados, comRotulo = true) {
  if (!dados.length) return []
  const folga = 16
  const larguraCaixa = (UTIL - folga) / 2
  const alturaCaixa = larguraCaixa * 0.72
  const blocos = comRotulo ? [{
    h: 44,
    manter: Math.round(alturaCaixa),
    draw(ctx, y) {
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.font = fonte(24, true)
      ctx.fillStyle = COR.rotulo
      ctx.fillText('Fotos:', MARGEM + 16, y + 22)
    },
  }] : []

  for (let i = 0; i < dados.length; i += 2) {
    const linha = dados.slice(i, i + 2)
    const legendas = linha.map(d => quebrarParagrafos(d.legenda, larguraCaixa - 8, 22))
    const alturaLegenda = Math.max(...legendas.map(l => l.length)) * 28 + 8
    blocos.push({
      h: Math.round(alturaCaixa + alturaLegenda + 24),
      manter: !comRotulo && i === 0 ? 0 : undefined,
      draw(ctx, y) {
        linha.forEach((d, col) => {
          const x = MARGEM + col * (larguraCaixa + folga)
          ctx.fillStyle = '#14171f'
          ctx.strokeStyle = COR.borda
          ctx.lineWidth = 2
          retanguloArredondado(ctx, x, y, larguraCaixa, alturaCaixa, 8)
          ctx.fill()
          ctx.stroke()

          if (d.img) {
            const r = Math.min(larguraCaixa / d.img.width, alturaCaixa / d.img.height)
            const lw = d.img.width * r
            const lh = d.img.height * r
            ctx.drawImage(d.img, x + (larguraCaixa - lw) / 2, y + (alturaCaixa - lh) / 2, lw, lh)
          } else {
            ctx.textAlign = 'center'
            ctx.textBaseline = 'middle'
            ctx.font = fonte(22, false)
            ctx.fillStyle = '#505a6e'
            ctx.fillText('Foto indisponível', x + larguraCaixa / 2, y + alturaCaixa / 2)
          }

          ctx.textAlign = 'center'
          legendas[col].forEach((l, k) => {
            ctx.font = fonte(22, false)
            ctx.fillStyle = COR.rotulo
            ctx.textBaseline = 'middle'
            ctx.fillText(l.map(t => t.t).join(''), x + larguraCaixa / 2, y + alturaCaixa + 22 + k * 28)
          })
          ctx.textAlign = 'left'
        })
      },
    })
  }
  return blocos
}

function dataHoraCurta(ts) {
  return ts
    ? new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : ''
}

function blocosRetornoProducao(val, comentarios) {
  if (!val && comentarios.length === 0) return []
  const x0 = MARGEM + 16
  const blocos = [{
    h: 56,
    manter: 120,
    draw(ctx, y) {
      ctx.fillStyle = '#282c3a'
      retanguloArredondado(ctx, x0, y + 6, UTIL - 32, 40, 8)
      ctx.fill()
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      ctx.font = fonte(22, true)
      ctx.fillStyle = '#a08cc8'
      ctx.fillText('RETORNO DA PRODUÇÃO', x0 + 16, y + 27)
    },
  }]

  if (val) {
    const aprovado = val.tipo === 'aprovado'
    const cor = aprovado ? COR.verde : COR.vermelho
    const fundo = aprovado ? 'rgba(46,204,113,0.15)' : 'rgba(224,80,80,0.15)'
    const rotulo = aprovado ? '✅ APROVADO' : '❌ REPROVADO'
    const detalhe = `por ${val.autor || '—'}${val.criado_em ? '  ·  ' + dataHoraCurta(val.criado_em) : ''}`
    blocos.push({
      h: 58,
      draw(ctx, y) {
        ctx.fillStyle = fundo
        retanguloArredondado(ctx, x0, y + 4, UTIL - 32, 44, 8)
        ctx.fill()
        ctx.textBaseline = 'middle'
        ctx.textAlign = 'left'
        ctx.font = fonte(26, true)
        ctx.fillStyle = cor
        ctx.fillText(rotulo, x0 + 16, y + 27)
        const w = ctx.measureText(rotulo).width
        ctx.font = fonte(24, false)
        ctx.fillStyle = COR.apagado
        ctx.fillText(ajustar(detalhe, 24, UTIL - 32 - 48 - w, false), x0 + 16 + w + 18, y + 27)
      },
    })
  }

  if (comentarios.length > 0) {
    blocos.push({
      h: 38,
      draw(ctx, y) {
        ctx.textBaseline = 'middle'
        ctx.textAlign = 'left'
        ctx.font = fonte(22, true)
        ctx.fillStyle = COR.rotulo
        ctx.fillText('Comentários:', x0 + 4, y + 19)
      },
    })
    for (const c of comentarios) {
      const cab = `${c.autor || '—'}${c.criado_em ? '  ·  ' + dataHoraCurta(c.criado_em) : ''}`
      blocos.push({
        h: 34,
        manter: 70,
        draw(ctx, y) {
          ctx.textBaseline = 'middle'
          ctx.textAlign = 'left'
          ctx.font = fonte(22, true)
          ctx.fillStyle = COR.roxo
          ctx.fillText(ajustar(cab, 22, UTIL - 48, true), x0 + 4, y + 17)
        },
      })
      quebrarParagrafos(c.texto || '', UTIL - 56, 26).forEach(l => blocos.push({
        h: 36,
        draw(ctx, y) { desenharRuns(ctx, l, x0 + 4, y + 18, 26, COR.texto) },
      }))
      blocos.push(blocoEspaco(8))
    }
  }
  blocos.push(blocoEspaco(6))
  return blocos
}

// ── Paginação e renderização ─────────────────────────────────────────────────

function paginar(blocos) {
  const disponivel = ALTURA_MAX_PAGINA - RODAPE
  const paginas = []
  let atual = { blocos: [], h: 0 }
  let secao = null

  const novaPagina = (blocoEhTitulo) => {
    paginas.push(atual)
    atual = { blocos: [blocoEspaco(34)], h: 34 }
    // Repete o título da seção na imagem seguinte ("(cont.)"), como no PDF
    if (secao && !blocoEhTitulo) {
      const t = blocoTitulo(secao.texto, secao.cor, true)
      atual.blocos.push(t)
      atual.h += t.h
    }
  }

  for (const b of blocos) {
    const precisa = b.h + (b.manter || 0)
    // Só quebra se a página atual já tem conteúdo desenhado (evita página vazia)
    const temConteudo = atual.blocos.some(x => x.draw)
    if (temConteudo && atual.h + precisa > disponivel) {
      novaPagina(b.secao !== undefined && b.secao !== null)
    }
    atual.blocos.push(b)
    atual.h += b.h
    if (b.secao !== undefined) secao = b.secao
  }
  paginas.push(atual)
  return paginas
}

function renderizar(paginas) {
  const geradoEm = new Date().toLocaleString('pt-BR')
  return paginas.map((pagina, i) => {
    const canvas = document.createElement('canvas')
    canvas.width = LARGURA
    canvas.height = pagina.h + RODAPE
    const ctx = canvas.getContext('2d')

    ctx.fillStyle = COR.fundo
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    let y = 0
    for (const b of pagina.blocos) {
      if (b.draw) b.draw(ctx, y)
      y += b.h
    }

    ctx.fillStyle = COR.ambar
    ctx.fillRect(0, 0, LARGURA, 6)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.font = fonte(20, false)
    ctx.fillStyle = '#465064'
    const textoRodape = paginas.length > 1
      ? `Imagem ${i + 1} de ${paginas.length}  |  Gerado em ${geradoEm}`
      : `Gerado em ${geradoEm}`
    ctx.fillText(textoRodape, LARGURA / 2, canvas.height - RODAPE / 2)
    ctx.textAlign = 'left'
    return canvas
  })
}

// ── Carregamento de imagens (logo / fotos) ───────────────────────────────────

export async function carregarImagem(urlParaBase64, url) {
  try {
    const b64 = await urlParaBase64(url)
    if (!b64) return null
    return await new Promise(res => {
      const img = new Image()
      img.onload = () => res(img)
      img.onerror = () => res(null)
      img.src = b64
    })
  } catch {
    return null
  }
}

// ── Download ─────────────────────────────────────────────────────────────────

function baixarCanvas(canvas, nome, tipo, qualidade) {
  return new Promise((ok, erro) => {
    canvas.toBlob(blob => {
      if (!blob) { erro(new Error('não foi possível gerar o arquivo da imagem')); return }
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = nome
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 3000)
      ok()
    }, tipo, qualidade)
  })
}

async function baixarCanvases(canvases, base, jpeg) {
  const ext = jpeg ? 'jpg' : 'png'
  const tipo = jpeg ? 'image/jpeg' : 'image/png'
  for (let i = 0; i < canvases.length; i++) {
    const nome = canvases.length > 1 ? `${base}_${i + 1}de${canvases.length}.${ext}` : `${base}.${ext}`
    await baixarCanvas(canvases[i], nome, tipo, jpeg ? 0.92 : undefined)
    if (i < canvases.length - 1) await new Promise(r => setTimeout(r, 500)) // evita bloqueio de downloads múltiplos
  }
}

function nomeBaseRelatorio(relatorio) {
  return `turno_${(relatorio.setor || 'relatorio').replace(/\s+/g, '_')}_${relatorio.data || 'sem_data'}`
}

// ── Relatório de turno ───────────────────────────────────────────────────────

const ehOcorrencia = i => i && (i.tipo === 'ocorrencia' || i.tipo === 'occ')
const ehAtividade = i => i && (i.tipo === 'atividade' || i.tipo === 'ativ')

function agruparPorTecnico(lista) {
  const grupos = []
  const mapa = new Map()
  for (const item of lista) {
    const nome = (item.executor || item.autor || 'Sem técnico').trim()
    if (!mapa.has(nome)) {
      const g = { nome, itens: [] }
      mapa.set(nome, g)
      grupos.push(g)
    }
    mapa.get(nome).itens.push(item)
  }
  return grupos
}

// Monta as imagens (canvases) do relatório — separado do download para poder testar
export async function montarImagensRelatorio(relatorio) {
  const { urlParaBase64, buscarRetornoProducao } = await import('./geradorPDF')

  const itens = relatorio.itens || []
  const ocorrencias = itens.filter(ehOcorrencia)
  const atividades = itens.filter(ehAtividade)

  const { validacoes, comentarios } = relatorio.id
    ? await buscarRetornoProducao(relatorio.id)
    : { validacoes: [], comentarios: [] }

  // Logo + todas as fotos, carregadas em paralelo
  const logoPromessa = carregarImagem(urlParaBase64, '/favicon.icon.png')
  const fotosPorItem = new Map()
  const promessasFotos = [...ocorrencias, ...atividades].map(async item => {
    const lista = (item.fotos || []).filter(f => f?.url)
    const dados = await Promise.all(lista.map(async (f, idx) => ({
      img: await carregarImagem(urlParaBase64, f.url),
      legenda: (f.legenda || `Foto ${idx + 1}`).trim(),
    })))
    fotosPorItem.set(item, dados)
  })
  const [logo] = await Promise.all([logoPromessa, ...promessasFotos])

  const dataFormatada = relatorio.data
    ? new Date(relatorio.data + 'T12:00').toLocaleDateString('pt-BR')
    : '—'

  const validacaoDoItem = item => validacoes.find(v => v.item_indice === itens.indexOf(item)) || null
  const comentariosDoItem = item => comentarios.filter(c => c.item_indice === itens.indexOf(item))

  const blocos = []
  blocos.push(blocoCabecalho(
    `${(relatorio.titulo || 'PASSAGEM DE TURNO').toUpperCase()} — MANUTENÇÃO`,
    `${relatorio.setor || '—'}   |   ${dataFormatada}   |   Turno: ${relatorio.turno || '—'}`,
    logo,
  ))
  blocos.push(blocoEspaco(22))

  const tecnicos = agruparPorTecnico([...itens.filter(i => ehOcorrencia(i) || ehAtividade(i))])

  if (tecnicos.length === 0) {
    blocos.push(blocoResumo([
      { rotulo: 'Técnico', valor: relatorio.tecnico || '—' },
      { rotulo: 'Responsável', valor: relatorio.responsavel || '—' },
      { rotulo: 'Ocorrências', valor: '0' },
      { rotulo: 'Atividades', valor: '0' },
    ]))
    blocos.push({
      h: 60,
      draw(ctx, y) {
        ctx.textBaseline = 'middle'
        ctx.textAlign = 'center'
        ctx.font = fonte(26, false)
        ctx.fillStyle = COR.apagado
        ctx.fillText('Nenhuma ocorrência ou atividade registrada.', LARGURA / 2, y + 30)
        ctx.textAlign = 'left'
      },
    })
  }

  tecnicos.forEach((grupo, gi) => {
    const ocs = grupo.itens.filter(ehOcorrencia)
    const ativs = grupo.itens.filter(ehAtividade)

    if (gi > 0) blocos.push(blocoEspaco(18))
    const resumo = blocoResumo([
      { rotulo: 'Técnico', valor: grupo.nome || relatorio.tecnico || '—' },
      { rotulo: 'Responsável', valor: relatorio.responsavel || '—' },
      { rotulo: 'Ocorrências', valor: String(ocs.length) },
      { rotulo: 'Atividades', valor: String(ativs.length) },
    ])
    resumo.secao = null
    resumo.manter = 260
    blocos.push(resumo)

    if (ocs.length > 0) {
      blocos.push(blocoTitulo(`OCORRÊNCIAS DO TURNO  —  ${grupo.nome.toUpperCase()}`, COR.laranja))
      ocs.forEach((o, n) => {
        blocos.push(blocoCartao(`Ocorrência ${n + 1}`, '#e05c2a'))
        blocos.push(...blocosCampo('Equipamento', o.equipamento || o.equip))
        blocos.push(...blocosCampo('Sintoma', o.sintoma))
        blocos.push(...blocosCampo('Modo/Impacto', `${o.modo || '—'} / ${o.impacto || '—'}`))
        blocos.push(...blocosCampo('Intervenção', o.intervencao || o.tipo_int))
        const ini = o.horario_inicio || ''
        const fim = o.horario_fim || ''
        const dh = Number(o.duracao_h) || 0
        const dm = Number(o.duracao_m) || 0
        if (ini || fim) {
          const dur = (dh || dm) ? `  (${[dh ? dh + 'h' : '', dm ? dm + 'min' : ''].filter(Boolean).join(' ')})` : ''
          blocos.push(...blocosCampo('Horário', `${ini || '—'} → ${fim || '—'}${dur}`))
        }
        blocos.push(...blocosCampo('Solução', o.solucao))
        blocos.push(blocoEspaco(6))
        blocos.push(...blocosFotos(fotosPorItem.get(o) || []))
        blocos.push(...blocosRetornoProducao(validacaoDoItem(o), comentariosDoItem(o)))
        blocos.push(blocoSeparador())
      })
    }

    if (ativs.length > 0) {
      if (ocs.length > 0) blocos.push(blocoEspaco(6))
      blocos.push(blocoTitulo(`ATIVIDADES PROGRAMADAS  —  ${grupo.nome.toUpperCase()}`, COR.azul))
      ativs.forEach((a, n) => {
        const cor = COR_STATUS[a.status] || '#5c6680'
        blocos.push(blocoCartao(`Atividade ${n + 1}`, cor, a.status || '', cor))
        blocos.push(...blocosCampo('Equipamento', a.equipamento || a.equip))
        blocos.push(...blocosCampo('Descrição', a.descricao || a.desc))
        blocos.push(blocoEspaco(6))
        blocos.push(...blocosFotos(fotosPorItem.get(a) || []))
        blocos.push(blocoSeparador())
      })
    }
  })

  const temFotos = [...fotosPorItem.values()].some(l => l.some(f => f.img))
  return { canvases: renderizar(paginar(blocos)), temFotos }
}

// Gera e baixa a(s) imagem(ns) do relatório. Retorna quantas imagens foram baixadas.
export async function gerarImagem(relatorio) {
  const { canvases, temFotos } = await montarImagensRelatorio(relatorio)
  await baixarCanvases(canvases, nomeBaseRelatorio(relatorio), temFotos)
  return canvases.length
}

// ── Relatórios que já são TEXTO de WhatsApp (Ronda, Manutenção em andamento) ──
//
// texto: usa o mesmo formato do WhatsApp — "*negrito*", linhas recuadas com
//        espaços, linhas em branco entre blocos. Uma linha inteira em negrito
//        (ex.: "*SETOR: ENVASE*") vira uma barra de seção colorida.
//
// opções:
//   titulo, subtitulo      cabeçalho da imagem
//   texto                  o texto do relatório
//   nomeArquivo            sem extensão
//   pularPrimeiraLinha     true quando a 1ª linha do texto é o título (já no cabeçalho)
//   corSecao(textoDaBarra) cor de cada barra de seção
export async function montarImagemTexto({
  titulo, subtitulo, texto, pularPrimeiraLinha = false, corSecao = () => COR.azul,
}) {
  const { urlParaBase64 } = await import('./geradorPDF')
  const logo = await carregarImagem(urlParaBase64, '/favicon.icon.png')

  const blocos = []
  blocos.push(blocoCabecalho(
    titulo,
    subtitulo || `Gerado em ${new Date().toLocaleString('pt-BR')}`,
    logo,
  ))
  blocos.push(blocoEspaco(24))

  const linhas = String(texto || '').split(/\r?\n/)
  if (pularPrimeiraLinha) linhas.shift()

  const px = 28
  const lh = 40
  for (const bruta of linhas) {
    if (!bruta.trim()) { blocos.push(blocoEspaco(16)); continue }

    const recuo = bruta.match(/^ */)[0].length
    const conteudo = bruta.trim()

    const barra = /^\*([^*\n]+)\*$/.exec(conteudo)
    if (barra && recuo === 0) {
      blocos.push(blocoTitulo(barra[1], corSecao(barra[1])))
      continue
    }

    const x = MARGEM + 12 + Math.min(recuo, 16) * 13
    quebrar(runsDeTexto(conteudo), LARGURA - MARGEM - x, px).forEach(linha => blocos.push({
      h: lh,
      draw(ctx, y) { desenharRuns(ctx, linha, x, y + lh / 2, px, COR.texto, '#ffffff') },
    }))
  }

  return renderizar(paginar(blocos))
}

// Gera e baixa a(s) imagem(ns) de um texto. Retorna quantas imagens foram baixadas.
export async function gerarImagemTexto(opcoes) {
  const canvases = await montarImagemTexto(opcoes)
  await baixarCanvases(canvases, opcoes.nomeArquivo || 'relatorio', false)
  return canvases.length
}

// ── Compartilhar / baixar / copiar imagens ────────────────────────────────────

// Canvases → arquivos PNG (File) prontos para compartilhar, baixar ou copiar
export async function canvasesParaArquivos(canvases, base) {
  const arquivos = []
  for (let i = 0; i < canvases.length; i++) {
    const blob = await new Promise(res => canvases[i].toBlob(res, 'image/png'))
    if (!blob) throw new Error('não foi possível gerar o arquivo da imagem')
    const nome = canvases.length > 1 ? `${base}_${i + 1}de${canvases.length}.png` : `${base}.png`
    arquivos.push(new File([blob], nome, { type: 'image/png' }))
  }
  return arquivos
}

// Gera a(s) imagem(ns) do FCA como arquivos
export async function gerarArquivosImagemFCA(fca) {
  const { canvases } = await montarImagensFCA(fca)
  const slug = String(fca.equipamento || 'fca')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'fca'
  const dia = fca.criado_em ? new Date(fca.criado_em).toISOString().slice(0, 10) : 'sem_data'
  return canvasesParaArquivos(canvases, `fca_${slug}_${dia}`)
}

// Abre o menu de compartilhar do celular (o WhatsApp aparece na lista) já com a
// imagem anexada. Retorna:
//   'compartilhado'  → a pessoa escolheu um app e enviou
//   'cancelado'      → a pessoa fechou o menu (não é erro)
//   'indisponivel'   → este navegador não compartilha arquivos (ex.: computador)
//   'bloqueado'      → o navegador recusou (ex.: passou tempo demais desde o toque)

export async function compartilharArquivosImagem(arquivos, { titulo, texto } = {}) {
  if (typeof navigator === 'undefined' || !navigator.share || !navigator.canShare?.({ files: arquivos })) {
    return 'indisponivel'
  }
  try {
    await navigator.share({
      files: arquivos,
      title: titulo,
      text: texto ?? titulo,
    })
    return 'compartilhado'
  } catch (e) {
    if (e?.name === 'AbortError') return 'cancelado'
    return 'bloqueado'
  }
}

export function podeCompartilharArquivos(arquivos) {
  return typeof navigator !== 'undefined' && !!navigator.share && !!navigator.canShare?.({ files: arquivos })
}

export async function baixarArquivos(arquivos) {
  for (let i = 0; i < arquivos.length; i++) {
    const url = URL.createObjectURL(arquivos[i])
    const link = document.createElement('a')
    link.href = url
    link.download = arquivos[i].name
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 3000)
    if (i < arquivos.length - 1) await new Promise(r => setTimeout(r, 500))
  }
}

// Copia a imagem para a área de transferência (para colar no WhatsApp Web etc.)
export function podeCopiarImagem() {
  return typeof ClipboardItem !== 'undefined' && !!navigator.clipboard?.write
}

export async function copiarImagem(arquivo) {
  await navigator.clipboard.write([new ClipboardItem({ [arquivo.type]: arquivo })])
}
