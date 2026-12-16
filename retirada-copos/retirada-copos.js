/**
 * Retirada dos copos — equipe digita o token e vê os 150 primeiros pedidos (Copo Bucks):
 * um copo por pedido, quantos exemplares o pedido tem e se já retirou. Filtro por nome ou e-mail
 * (parte do texto, sem diferença de maiúsculas e acentos) e por situação.
 *
 * API: portal.iecg.com.br · GET /api/public/brinde/:eventId/contemplados  (Authorization: Bearer <token>)
 * O token fica só nesta aba (sessionStorage) e some ao fechar ou ao tocar em "Sair".
 */
;(function () {
  'use strict'

  const C = window.RETIRADA_COPOS || {}
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
  const API = (LOCAL ? 'http://localhost:3005' : C.api || '') + '/api/public/brinde'
  const CHAVE_TOKEN = 'retirada-copos:token'
  const ATUALIZAR_A_CADA_MS = 60000

  const $ = id => document.getElementById(id)
  const telaEntrada = $('tela-entrada')
  const telaLista = $('tela-lista')
  const formToken = $('form-token')
  const inputToken = $('token')
  const erroToken = $('erro-token')
  const btnEntrar = $('btn-entrar')
  const btnSair = $('btn-sair')
  const btnAtualizar = $('btn-atualizar')
  const erroLista = $('erro-lista')
  const filtro = $('filtro')
  const filtroStatus = $('status')
  const linhas = $('linhas')

  let contemplados = []
  let timer = null

  /* Monta elementos sem innerHTML: texto vindo da API entra sempre como texto. */
  function h(tag, attrs, ...filhos) {
    const el = document.createElement(tag)
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === 'class') el.className = v
      else if (v != null) el.setAttribute(k, v)
    })
    filhos.flat().forEach(f => {
      if (f != null && f !== false) el.append(f instanceof Node ? f : String(f))
    })
    return el
  }

  // "José" e "jose" casam; também ignora maiúsculas.
  const normalizar = s =>
    String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

  const dataHora = iso =>
    iso
      ? new Date(iso).toLocaleString('pt-BR', {
          day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
        })
      : ''

  function mostrarErro(el, texto) {
    el.hidden = !texto
    el.textContent = texto || ''
  }

  /* ----------------------------- API ----------------------------- */

  class ErroAcesso extends Error {}

  async function buscarLista(token) {
    const url = API + '/' + encodeURIComponent(C.eventoId || '') + '/contemplados?limite=' + (C.limite || 150)
    let resposta
    try {
      // Authorization (e não um cabeçalho próprio): o proxy do portal só libera cabeçalhos conhecidos no CORS
      resposta = await fetch(url, { headers: { Authorization: 'Bearer ' + token }, cache: 'no-store' })
    } catch (e) {
      throw new Error('Sem conexão com o servidor. Confira a internet e tente de novo.')
    }
    const dados = await resposta.json().catch(() => ({}))
    if (resposta.status === 401) throw new ErroAcesso(dados.message || 'Token inválido.')
    if (!resposta.ok) throw new Error(dados.message || 'Não foi possível carregar a lista agora.')
    return Array.isArray(dados.contemplados) ? dados.contemplados : []
  }

  /* ----------------------------- ENTRADA ----------------------------- */

  formToken.addEventListener('submit', async e => {
    e.preventDefault()
    const token = inputToken.value.trim()
    if (!token) {
      mostrarErro(erroToken, 'Digite o token.')
      inputToken.focus()
      return
    }
    btnEntrar.disabled = true
    btnEntrar.textContent = 'Entrando...'
    mostrarErro(erroToken, '')
    try {
      contemplados = await buscarLista(token)
      sessionStorage.setItem(CHAVE_TOKEN, token)
      inputToken.value = ''
      abrirLista()
    } catch (err) {
      mostrarErro(erroToken, err.message)
    } finally {
      btnEntrar.disabled = false
      btnEntrar.textContent = 'Entrar'
    }
  })

  function abrirLista() {
    telaEntrada.hidden = true
    telaLista.hidden = false
    btnSair.hidden = false
    marcarAtualizado()
    desenhar()
    clearInterval(timer)
    timer = setInterval(atualizar, ATUALIZAR_A_CADA_MS)
    filtro.focus()
  }

  function sair(mensagem) {
    clearInterval(timer)
    sessionStorage.removeItem(CHAVE_TOKEN)
    contemplados = []
    linhas.replaceChildren()
    telaLista.hidden = true
    btnSair.hidden = true
    telaEntrada.hidden = false
    mostrarErro(erroToken, mensagem || '')
    inputToken.focus()
  }
  btnSair.addEventListener('click', () => sair())

  /* ----------------------------- LISTA ----------------------------- */

  async function atualizar() {
    const token = sessionStorage.getItem(CHAVE_TOKEN)
    if (!token) return sair()
    btnAtualizar.disabled = true
    btnAtualizar.textContent = 'Atualizando...'
    try {
      contemplados = await buscarLista(token)
      mostrarErro(erroLista, '')
      marcarAtualizado()
      desenhar()
    } catch (err) {
      if (err instanceof ErroAcesso) return sair('O token não vale mais. Entre de novo.')
      mostrarErro(erroLista, err.message)
    } finally {
      btnAtualizar.disabled = false
      btnAtualizar.textContent = 'Atualizar'
    }
  }
  btnAtualizar.addEventListener('click', atualizar)

  function marcarAtualizado() {
    $('atualizado').textContent =
      'Atualizado às ' + new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) +
      ' · atualiza sozinho a cada minuto'
  }

  function resumo() {
    const total = contemplados.reduce((s, p) => s + p.copos, 0)
    const retirados = contemplados.filter(p => p.retirou).reduce((s, p) => s + p.copos, 0)
    $('n-copos').textContent = total
    $('n-retirados').textContent = retirados
    $('n-faltam').textContent = total - retirados
  }

  function filtrados() {
    const termo = normalizar(filtro.value)
    const status = filtroStatus.value
    return contemplados.filter(p => {
      if (status === 'sim' && !p.retirou) return false
      if (status === 'nao' && p.retirou) return false
      if (!termo) return true
      return normalizar(p.nome).includes(termo) || normalizar(p.email).includes(termo)
    })
  }

  function linha(p) {
    return h(
      'tr',
      { class: p.retirou ? 'retirou' : null },
      h('td', { class: 'num pos' }, p.posicao),
      h(
        'td',
        { class: 'quem' },
        h('div', { class: 'nome' }, p.nome || 'Sem nome'),
        h('div', { class: 'email' }, p.email || 'sem e-mail')
      ),
      h(
        'td',
        { class: 'num' },
        h('span', { class: 'copos' }, p.exemplares),
        h('span', { class: 'rotulo' }, p.exemplares > 1 ? ' exemplares' : ' exemplar')
      ),
      h(
        'td',
        { class: 'status' },
        h('span', { class: 'selo ' + (p.retirou ? 'sim' : 'nao') }, p.retirou ? 'Já retirou' : 'Não retirou'),
        p.retiradoEm ? h('span', { class: 'quando' }, dataHora(p.retiradoEm)) : null
      )
    )
  }

  function desenhar() {
    resumo()
    const lista = filtrados()
    const filtrando = filtro.value.trim() || filtroStatus.value
    $('contagem').textContent = filtrando
      ? 'Mostrando ' + lista.length + ' de ' + contemplados.length + ' pedidos'
      : contemplados.length + ' pedidos'
    if (!lista.length) {
      linhas.replaceChildren(
        h('tr', null, h('td', { class: 'vazio', colspan: '4' }, 'Nenhum pedido com esse filtro.'))
      )
      return
    }
    linhas.replaceChildren(...lista.map(linha))
  }

  filtro.addEventListener('input', desenhar)
  filtroStatus.addEventListener('change', desenhar)

  /* Já tem token nesta aba? Entra direto. */
  if (sessionStorage.getItem(CHAVE_TOKEN)) {
    telaEntrada.hidden = true
    atualizar().then(() => {
      if (sessionStorage.getItem(CHAVE_TOKEN)) abrirLista()
    })
  }
})()
