// Chama a Edge Function `gerar-fca` do Supabase (supabase/functions/gerar-fca).
// A chave da IA fica LÁ, no servidor — o app só envia a ocorrência.
//
// Retorna sempre { ok: true, fca, meta } ou { ok: false, erro } (erro já em
// português, pronto para mostrar).

import { bd } from './supabase'

const NOME_DA_FUNCAO = 'gerar-fca'

const MSG_NAO_PUBLICADA =
  'A função de IA ainda não foi publicada no Supabase. Veja o passo a passo em supabase/functions/gerar-fca/LEIAME.md.'

// A função devolve { erro: "..." } com a explicação; o supabase-js a esconde
// dentro de error.context (a Response). Aqui ela é recuperada.
async function mensagemDoErro(error) {
  const resposta = error?.context
  if (resposta && typeof resposta.json === 'function') {
    if (resposta.status === 404) return MSG_NAO_PUBLICADA
    try {
      const corpo = await resposta.json()
      if (corpo?.erro) return corpo.erro
    } catch { /* corpo não era JSON */ }
  }
  if (error?.name === 'FunctionsFetchError' || /failed to send a request/i.test(error?.message || '')) {
    return 'Não foi possível chamar a função de IA. Verifique a internet — e se ela já foi publicada (supabase/functions/gerar-fca/LEIAME.md).'
  }
  return error?.message || 'Erro ao chamar a IA.'
}

export async function gerarFcaComIA(ocorrencia) {
  try {
    const { data, error } = await bd.functions.invoke(NOME_DA_FUNCAO, { body: { ocorrencia } })
    if (error) return { ok: false, erro: await mensagemDoErro(error) }
    if (!data?.fca) return { ok: false, erro: data?.erro || 'A IA devolveu uma resposta inesperada.' }
    return { ok: true, fca: data.fca, meta: data.meta || {} }
  } catch (e) {
    return { ok: false, erro: await mensagemDoErro(e) }
  }
}
