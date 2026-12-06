// Campo de equipamento com lista de sugestões PRÓPRIA.
//
// Por que existe: o <datalist> do navegador, no celular, joga as sugestões numa
// barra em cima do teclado — pequena, difícil de ler e de tocar. Aqui a lista é
// desenhada logo ABAIXO do campo, enquanto a pessoa digita, e o teclado do
// celular fica sem corretor/sugestões (autoCorrect/spellCheck desligados).
//
// Aceita texto livre (equipamento que não está cadastrado) e cada sugestão
// mostra "TAG — Nome", igual à lista cadastrada em Admin.
//
// Props:
//   valor, aoMudar(textoNovo)   campo controlado (texto simples)
//   equipamentos                lista [{ id, tag, nome }]
//   placeholder                 texto de exemplo do campo

import { useEffect, useMemo, useRef, useState } from 'react'

const MAX_SUGESTOES = 8

// minúsculas + sem acentos ("helice" acha "Hélice")
function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function rotuloDe(eq) {
  return eq.tag ? `${eq.tag} — ${eq.nome}` : eq.nome
}

export default function CampoEquipamento({ valor, aoMudar, equipamentos = [], placeholder }) {
  const [aberto, setAberto] = useState(false)
  const [ativo, setAtivo] = useState(-1)       // sugestão destacada pelo teclado (setas)
  const inputRef = useRef(null)
  const listaRef = useRef(null)

  // Sugestões: todas as palavras digitadas precisam aparecer no "TAG — Nome".
  // Quem COMEÇA com o que foi digitado vem primeiro (tag certinha no topo).
  const sugestoes = useMemo(() => {
    const termos = normalizar(valor).split(/\s+/).filter(Boolean)
    if (termos.length === 0) return []
    const textoCompleto = normalizar(valor).trim()

    return equipamentos
      .map(eq => {
        const rotulo = rotuloDe(eq)
        return { eq, rotulo, norm: normalizar(rotulo), tag: normalizar(eq.tag) }
      })
      .filter(x => termos.every(t => x.norm.includes(t)))
      .sort((a, b) => {
        const pa = a.tag.startsWith(termos[0]) ? 0 : a.norm.startsWith(termos[0]) ? 1 : 2
        const pb = b.tag.startsWith(termos[0]) ? 0 : b.norm.startsWith(termos[0]) ? 1 : 2
        return pa - pb || a.rotulo.localeCompare(b.rotulo, 'pt-BR')
      })
      // se o texto já é exatamente uma das opções (acabou de escolher), não precisa listar
      .filter((x, _, todas) => !(todas.length === 1 && x.norm === textoCompleto))
      .slice(0, MAX_SUGESTOES)
  }, [valor, equipamentos])

  const mostrarLista = aberto && sugestoes.length > 0

  // Mantém a lista visível quando abre (o teclado do celular ocupa parte da tela)
  useEffect(() => {
    if (mostrarLista) listaRef.current?.scrollIntoView?.({ block: 'nearest' })
  }, [mostrarLista, sugestoes.length])

  function escolher(sugestao) {
    aoMudar(sugestao.rotulo)
    setAberto(false)
    setAtivo(-1)
    inputRef.current?.blur() // recolhe o teclado do celular: a pessoa já viu o que escolheu
  }

  function aoTeclar(e) {
    if (!mostrarLista) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setAtivo(i => (i + 1) % sugestoes.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setAtivo(i => (i <= 0 ? sugestoes.length - 1 : i - 1))
    } else if (e.key === 'Enter' && ativo >= 0) {
      e.preventDefault()
      escolher(sugestoes[ativo])
    } else if (e.key === 'Escape') {
      setAberto(false)
    }
  }

  return (
    <div style={{ position: 'relative' }}>
      <input
        ref={inputRef}
        type="text"
        name="equipamento-sem-autopreenchimento"
        placeholder={placeholder}
        value={valor}
        onChange={e => { aoMudar(e.target.value); setAberto(true); setAtivo(-1) }}
        onFocus={() => setAberto(true)}
        onBlur={() => setAberto(false)}
        onKeyDown={aoTeclar}
        // Sem barra de sugestões/corretor do teclado do celular:
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="done"
        role="combobox"
        aria-expanded={mostrarLista}
        aria-autocomplete="list"
      />

      {mostrarLista && (
        <ul
          ref={listaRef}
          role="listbox"
          // Mantém o foco no campo ao tocar na lista (senão o campo perderia o
          // foco antes do toque ser registrado e a lista sumiria).
          onMouseDown={e => e.preventDefault()}
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 40,
            margin: 0,
            padding: 4,
            listStyle: 'none',
            background: 'var(--cor-fundo-3)',
            border: '1px solid var(--cor-borda-2)',
            borderRadius: 'var(--raio)',
            boxShadow: '0 8px 24px rgba(0, 0, 0, 0.5)',
            maxHeight: 300,
            overflowY: 'auto',
          }}
        >
          {sugestoes.map((s, i) => (
            <li
              key={s.eq.id ?? s.rotulo}
              role="option"
              aria-selected={i === ativo}
              onClick={() => escolher(s)}
              onMouseEnter={() => setAtivo(i)}
              style={{
                padding: '11px 12px',          // alvo de toque confortável no celular
                borderRadius: 3,
                cursor: 'pointer',
                fontSize: 13,
                lineHeight: 1.3,
                color: 'var(--cor-texto)',
                background: i === ativo ? 'var(--cor-fundo-4)' : 'transparent',
              }}
            >
              {s.eq.tag
                ? <><strong style={{ color: 'var(--ambar)' }}>{s.eq.tag}</strong> — {s.eq.nome}</>
                : s.eq.nome}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
