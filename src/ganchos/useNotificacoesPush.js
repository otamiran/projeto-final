// Gancho React para notificações push — pede a permissão automaticamente
// assim que a pessoa faz login (sem precisar clicar em nada), e também
// controla o botão manual 🔔 na barra superior (pra quem recusou sem
// querer e quer tentar de novo, ou quer desativar).

import { useState, useEffect, useRef, useCallback } from 'react'
import {
  suportaNotificacoesPush,
  statusNotificacoes,
  ativarNotificacoes,
  desativarNotificacoes,
} from '../utilitarios/pushNotificacoes'
import { NOTIFICACOES_ATIVAS } from '../utilitarios/constantes'

export function useNotificacoesPush(sessao, mostrarAviso) {
  // 'carregando' | 'ativo' | 'inativo' | 'negado' | 'indisponivel'
  const [status, setStatus] = useState(NOTIFICACOES_ATIVAS ? 'carregando' : 'desligado')
  const jaTentouAutomatico = useRef(false)

  const atualizarStatus = useCallback(async () => {
    if (!suportaNotificacoesPush()) {
      setStatus('indisponivel')
      return
    }
    setStatus(await statusNotificacoes())
  }, [])

  // Notificações DESLIGADAS (NOTIFICACOES_ATIVAS = false em constantes.js):
  // cancela a inscrição push que este aparelho ainda tenha de antes — assim ele
  // deixa de receber avisos mesmo que o servidor ainda tente enviar — e não
  // pede mais permissão a ninguém.
  useEffect(() => {
    if (NOTIFICACOES_ATIVAS) return
    desativarNotificacoes().catch(() => {})
  }, [])

  useEffect(() => {
    if (!NOTIFICACOES_ATIVAS) return
    atualizarStatus()
  }, [atualizarStatus])

  // Pede a permissão sozinho, uma vez por login, assim que a pessoa entra.
  // Se o navegador já tiver "negado" antes, ele nem mostra a caixinha de
  // novo (isso é uma trava do próprio navegador — nenhum site consegue
  // forçar depois de um "não").
  useEffect(() => {
    if (!NOTIFICACOES_ATIVAS || !sessao || jaTentouAutomatico.current || status !== 'inativo') return
    jaTentouAutomatico.current = true

    ;(async () => {
      try {
        const nome = sessao?.tecnico || sessao?.login || sessao?.nome || ''
        await ativarNotificacoes(nome, sessao?.id)
        setStatus('ativo')
        mostrarAviso?.('🔔 Notificações ativadas neste aparelho!')
      } catch {
        // A pessoa fechou/recusou a caixinha do navegador — sem problema,
        // ela ainda pode tentar de novo tocando no sino manualmente.
        await atualizarStatus()
      }
    })()
  }, [sessao, status, atualizarStatus, mostrarAviso])

  async function alternar() {
    if (!NOTIFICACOES_ATIVAS) return
    try {
      if (status === 'ativo') {
        await desativarNotificacoes()
        setStatus('inativo')
        mostrarAviso?.('🔕 Notificações desativadas.')
      } else {
        setStatus('carregando')
        const nome = sessao?.tecnico || sessao?.login || sessao?.nome || ''
        await ativarNotificacoes(nome, sessao?.id)
        setStatus('ativo')
        mostrarAviso?.('🔔 Notificações ativadas neste aparelho!')
      }
    } catch (erro) {
      await atualizarStatus()
      mostrarAviso?.(erro.message || 'Não foi possível alterar as notificações.', true)
    }
  }

  return { status, alternar }
}
