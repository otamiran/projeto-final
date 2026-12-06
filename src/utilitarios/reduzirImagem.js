// Reduz uma foto antes de enviar: fotos de celular têm vários MB e demoram
// para subir na rede da fábrica. Redimensiona para no máximo `ladoMax` px
// (padrão 1600 — de sobra para ler a foto no FCA e na imagem compartilhada) e
// regrava em JPEG. Se algo falhar, devolve o arquivo ORIGINAL, sem erro.

export async function reduzirImagem(arquivo, ladoMax = 1600, qualidade = 0.85) {
  const url = URL.createObjectURL(arquivo)
  try {
    const img = await new Promise((ok, erro) => {
      const el = new Image()
      el.onload = () => ok(el)
      el.onerror = () => erro(new Error('imagem inválida'))
      el.src = url
    })

    const w0 = img.naturalWidth || img.width
    const h0 = img.naturalHeight || img.height
    const r = Math.min(1, ladoMax / Math.max(w0, h0))
    // Já é pequena e já é JPEG: não mexe (evita perder qualidade à toa)
    if (r === 1 && /jpe?g/i.test(arquivo.type)) return arquivo

    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(w0 * r))
    canvas.height = Math.max(1, Math.round(h0 * r))
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff'            // PNG com transparência vira fundo branco no JPEG
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height) // já respeita a rotação EXIF da foto

    const blob = await new Promise(res => canvas.toBlob(res, 'image/jpeg', qualidade))
    if (!blob || blob.size >= arquivo.size) return arquivo // não compensou: mantém o original
    return new File([blob], (arquivo.name || 'foto').replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
  } catch {
    return arquivo
  } finally {
    URL.revokeObjectURL(url)
  }
}
