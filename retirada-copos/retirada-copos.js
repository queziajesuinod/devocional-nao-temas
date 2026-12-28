/**
 * Retirada dos copos — equipe digita o token e vê os 150 primeiros pedidos (Copo Bucks):
 * um copo por pedido, o campus, quantos exemplares o pedido tem e se já retirou. Busca por nome,
 * e-mail ou campus (parte do texto, sem diferença de maiúsculas e acentos), filtro por campus e
 * por situação, e ordenação por qualquer coluna (toque no cabeçalho; no celular, "Ordenar por").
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
  const filtroCampus = $('campus')
  const selOrdem = $('ordem')
  const cabecalhos = Array.from(document.querySelectorAll('th[data-coluna]'))
  const linhas = $('linhas')

  const SEM_CAMPUS = '__sem__'
  const COLUNAS = 5

  let contemplados = []
  let timer = null
  let ordem = { coluna: 'posicao', dir: 1 } // dir: 1 crescente, -1 decrescente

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

  const comparaTexto = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true }).compare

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
    const campus = filtroCampus.value
    return contemplados.filter(p => {
      if (status === 'sim' && !p.retirou) return false
      if (status === 'nao' && p.retirou) return false
      if (campus === SEM_CAMPUS ? p.campus : campus && p.campus !== campus) return false
      if (!termo) return true
      return [p.nome, p.email, p.campus].some(v => normalizar(v).includes(termo))
    })
  }

  /* ----------------------------- ORDENAÇÃO ----------------------------- */

  // Campos vazios ficam sempre no fim, em qualquer direção.
  function porTexto(a, b, dir) {
    if (!a || !b) return (a ? 0 : 1) - (b ? 0 : 1)
    return dir * comparaTexto(a, b)
  }

  const COMPARAR = {
    posicao: (a, b, dir) => dir * (a.posicao - b.posicao),
    nome: (a, b, dir) => porTexto(a.nome, b.nome, dir),
    campus: (a, b, dir) => porTexto(a.campus, b.campus, dir),
    exemplares: (a, b, dir) => dir * (a.exemplares - b.exemplares),
    // Crescente: quem ainda não retirou primeiro; depois os que retiraram, do mais antigo ao mais novo.
    retirada: (a, b, dir) =>
      dir * ((a.retirou - b.retirou) || (new Date(a.retiradoEm || 0) - new Date(b.retiradoEm || 0)))
  }

  function ordenados(lista) {
    const comparar = COMPARAR[ordem.coluna] || COMPARAR.posicao
    return [...lista].sort((a, b) => comparar(a, b, ordem.dir) || a.posicao - b.posicao)
  }

  function marcarOrdem() {
    cabecalhos.forEach(th => {
      const ativa = th.dataset.coluna === ordem.coluna
      if (ativa) th.setAttribute('aria-sort', ordem.dir > 0 ? 'ascending' : 'descending')
      else th.removeAttribute('aria-sort')
    })
    selOrdem.value = ordem.coluna + ':' + (ordem.dir > 0 ? 'asc' : 'desc')
  }

  cabecalhos.forEach(th =>
    th.querySelector('button').addEventListener('click', () => {
      const coluna = th.dataset.coluna
      ordem = { coluna, dir: ordem.coluna === coluna ? -ordem.dir : 1 }
      desenhar()
    })
  )

  selOrdem.addEventListener('change', () => {
    const [coluna, sentido] = selOrdem.value.split(':')
    ordem = { coluna, dir: sentido === 'desc' ? -1 : 1 }
    desenhar()
  })

  /* Opções do filtro de campus a partir da lista (mantém a escolha atual se ela ainda existir). */
  function opcoesCampus() {
    const atual = filtroCampus.value
    const nomes = [...new Set(contemplados.map(p => p.campus).filter(Boolean))].sort(comparaTexto)
    const semCampus = contemplados.some(p => !p.campus)
    const opcoes = [
      h('option', { value: '' }, 'Todos os campus'),
      ...nomes.map(n => h('option', { value: n }, n)),
      semCampus ? h('option', { value: SEM_CAMPUS }, 'Sem campus informado') : null
    ].filter(Boolean)
    filtroCampus.replaceChildren(...opcoes)
    filtroCampus.value = [...filtroCampus.options].some(o => o.value === atual) ? atual : ''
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
      h('td', { class: 'campus' + (p.campus ? '' : ' vazio-campus') }, p.campus || 'Sem campus'),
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
    opcoesCampus()
    marcarOrdem()
    const lista = ordenados(filtrados())
    const filtrando = filtro.value.trim() || filtroStatus.value || filtroCampus.value
    $('contagem').textContent = filtrando
      ? 'Mostrando ' + lista.length + ' de ' + contemplados.length + ' pedidos'
      : contemplados.length + ' pedidos'
    if (!lista.length) {
      linhas.replaceChildren(
        h('tr', null, h('td', { class: 'vazio', colspan: String(COLUNAS) }, 'Nenhum pedido com esse filtro.'))
      )
      return
    }
    linhas.replaceChildren(...lista.map(linha))
  }

  filtro.addEventListener('input', desenhar)
  filtroStatus.addEventListener('change', desenhar)
  filtroCampus.addEventListener('change', desenhar)

  /* Já tem token nesta aba? Entra direto. */
  if (sessionStorage.getItem(CHAVE_TOKEN)) {
    telaEntrada.hidden = true
    atualizar().then(() => {
      if (sessionStorage.getItem(CHAVE_TOKEN)) abrirLista()
    })
  }
})()
