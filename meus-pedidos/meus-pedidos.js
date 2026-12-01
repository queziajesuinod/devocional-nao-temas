/**
 * Meus pedidos — busca o pedido e entrega o comprovante (QR Code da retirada).
 *
 * 1. Busca por pedido, e-mail, WhatsApp ou CPF (a API devolve só dados mascarados).
 * 2. "Receber por e-mail": a API checa o e-mail antes (erro de digitação, domínio, recusas
 *    anteriores), envia e devolve um envioId. A página consulta a entrega por ~90s.
 * 3. Se o e-mail voltar (inexistente, caixa cheia...), oferece o WhatsApp CADASTRADO,
 *    mostrando só o final do número, e envia depois que a pessoa confirma.
 *
 * API: portal.iecg.com.br  ·  /api/public/ticket-delivery/{search,email,email/:id,whatsapp}
 */
;(function () {
  'use strict'

  const C = window.MEUS_PEDIDOS || {}
  const LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname)
  const API = (LOCAL ? 'http://localhost:3005' : C.api || '') + '/api/public/ticket-delivery'
  const INTERVALO_STATUS_MS = 6000
  const LIMITE_STATUS_MS = 150000

  const MOTIVOS = {
    formato: 'O e-mail cadastrado no pedido está incompleto.',
    digitacao: 'O e-mail cadastrado no pedido parece ter um erro de digitação.',
    dominio_inexistente: 'O endereço do e-mail cadastrado não existe.',
    email_inexistente: 'Esse e-mail não existe. Provavelmente foi digitado errado na compra.',
    caixa_cheia: 'A caixa desse e-mail está cheia e recusou a mensagem.',
    nao_entregue: 'Não conseguimos entregar nesse e-mail.',
    sem_email: 'Este pedido não tem e-mail cadastrado.'
  }

  const $ = id => document.getElementById(id)
  const form = $('form-busca')
  const input = $('busca')
  const btnBuscar = $('btn-buscar')
  const secao = $('resultado')
  const aviso = $('aviso')
  const lista = $('lista')

  /* Aberta direto do computador, "../" não abre a página inicial sozinha. */
  if (location.protocol === 'file:')
    document.querySelectorAll('[data-inicio]').forEach(a => {
      a.href = a.getAttribute('href').replace('../', '../index.html')
    })

  /* WhatsApp do atendimento */
  const linkAtendimento = texto =>
    'https://wa.me/' + (C.whatsapp || '') + '?text=' + encodeURIComponent(texto)
  document.querySelectorAll('[data-whats]').forEach(a => {
    a.href = linkAtendimento(
      'Olá! Comprei o devocional 365 Vezes Não Temas! e preciso do meu comprovante.'
    )
  })
  document.querySelectorAll('[data-whats-numero]').forEach(e => {
    e.textContent = C.whatsappExibir || ''
  })

  /* Monta elementos sem innerHTML: todo texto vindo da API entra como texto. */
  function h(tag, attrs, ...filhos) {
    const el = document.createElement(tag)
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === 'class') el.className = v
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v)
      else if (v !== false && v != null) el.setAttribute(k, v === true ? '' : v)
    })
    filhos.flat().forEach(f => {
      if (f != null && f !== false) el.append(f instanceof Node ? f : String(f))
    })
    return el
  }

  async function chamar(caminho, opcoes) {
    let resposta
    try {
      resposta = await fetch(API + caminho, opcoes)
    } catch (e) {
      throw new Error('Sem conexão com o servidor. Confira sua internet e tente de novo.')
    }
    const dados = await resposta.json().catch(() => ({}))
    if (!resposta.ok) throw new Error(dados.message || 'Não foi possível concluir agora.')
    return dados
  }
  const postar = (caminho, corpo) =>
    chamar(caminho, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo)
    })

  function mostrarAviso(texto, erro) {
    secao.hidden = false
    aviso.hidden = !texto
    aviso.textContent = texto || ''
    aviso.className = 'aviso' + (erro ? ' erro' : '')
  }

  /* ----------------------------- BUSCA ----------------------------- */

  form.addEventListener('submit', async e => {
    e.preventDefault()
    const termo = input.value.trim()
    lista.replaceChildren()
    if (termo.length < 3) {
      mostrarAviso('Digite o código do pedido, o e-mail, o WhatsApp ou o CPF usado na compra.', true)
      input.focus()
      return
    }
    btnBuscar.disabled = true
    btnBuscar.textContent = 'Buscando...'
    mostrarAviso('')
    try {
      const q = new URLSearchParams({ q: termo })
      if (C.eventoId) q.set('eventId', C.eventoId)
      const { resultados = [] } = await chamar('/search?' + q.toString())
      if (!resultados.length) {
        mostrarAviso(
          'Nenhum pedido encontrado. Tente de outro jeito: pelo WhatsApp, pelo CPF ou pelo código do pedido.',
          true
        )
        return
      }
      mostrarAviso(
        resultados.length > 1 ? 'Encontramos ' + resultados.length + ' pedidos.' : ''
      )
      resultados.forEach(p => lista.append(cartaoPedido(p)))
      secao.scrollIntoView({ behavior: 'smooth', block: 'start' })
    } catch (err) {
      mostrarAviso(err.message, true)
    } finally {
      btnBuscar.disabled = false
      btnBuscar.textContent = 'Buscar'
    }
  })

  // "2026-11-12" -> "12/11/2026" (sem fuso: a API manda só a data)
  const dataBr = iso => (iso ? iso.split('-').reverse().join('/') : '')
  const nomeDoPedido = p => (p.dataCompra ? 'Pedido de ' + dataBr(p.dataCompra) : 'Seu pedido')

  function cartaoPedido(p) {
    const status = h('div', { class: 'status', hidden: true, role: 'status' })
    const acoes = h('div', { class: 'acoes' })
    const ctx = { p, status, acoes }
    const exemplares = p.quantidade > 1 ? p.quantidade + ' exemplares' : '1 exemplar'

    const contato = h(
      'div',
      { class: 'contato' },
      p.email ? h('p', null, 'E-mail do pedido: ', h('b', null, p.email.mascarado)) : null,
      p.whatsapp ? h('p', null, 'WhatsApp do pedido: ', h('b', null, p.whatsapp)) : null
    )

    if (!p.podeEnviar) {
      status.hidden = false
      status.append(
        h('strong', null, 'Pagamento pendente'),
        h('p', null, 'Enviamos o comprovante assim que o pagamento for confirmado.')
      )
    } else if (!p.email || p.email.suspeito) {
      // E-mail ausente ou com erro de digitação: nem tenta, vai direto para o WhatsApp.
      const motivo = !p.email ? 'sem_email' : 'digitacao'
      oferecerWhatsapp(ctx, motivo, p.email && p.email.sugestao)
    } else {
      acoes.append(
        h('button', { class: 'btn', type: 'button', onclick: () => enviarEmail(ctx) }, 'Receber por e-mail')
      )
    }

    return h(
      'article',
      { class: 'pedido' },
      h(
        'div',
        { class: 'pedido-topo' },
        h('h3', null, nomeDoPedido(p)),
        h('span', { class: 'selo' + (p.podeEnviar ? '' : ' espera') }, p.podeEnviar ? 'Pago' : 'Pendente')
      ),
      h(
        'div',
        { class: 'pedido-corpo' },
        h('p', { class: 'meta' }, [p.primeiroNome ? 'Comprado por ' + p.primeiroNome : null, exemplares].filter(Boolean).join(' · ')),
        contato,
        status, // explicação antes dos botões: a pessoa lê o motivo e o número, depois confirma
        acoes
      )
    )
  }

  /* ----------------------------- E-MAIL ----------------------------- */

  function painel(ctx, tipo, titulo, ...conteudo) {
    ctx.status.hidden = false
    ctx.status.className = 'status' + (tipo ? ' ' + tipo : '')
    ctx.status.replaceChildren(h('strong', null, titulo), ...conteudo.filter(Boolean))
  }

  async function enviarEmail(ctx) {
    ctx.acoes.replaceChildren()
    painel(ctx, '', 'Enviando...', h('p', null, 'Preparando o seu comprovante.'))
    try {
      const r = await postar('/email', { ref: ctx.p.ref })
      if (r.status === 'enviado') return acompanharEntrega(ctx, r)
      oferecerWhatsapp(ctx, r.motivo || r.status, r.sugestao)
    } catch (err) {
      painel(ctx, 'problema', 'Não deu certo', h('p', null, err.message))
      ctx.acoes.append(botaoTentarDeNovo(ctx))
    }
  }

  function acompanharEntrega(ctx, envio) {
    const barra = h('i')
    const texto = h('p', null, 'Enviado para ' + envio.email + '. Conferindo se chegou...')
    painel(ctx, '', 'Verificando a entrega', texto, h('div', { class: 'trilho', 'aria-hidden': 'true' }, barra))
    const inicio = Date.now()
    const janelaMs = (envio.janelaSegundos || 90) * 1000

    const progresso = setInterval(() => {
      barra.style.transform = 'scaleX(' + Math.min(1, (Date.now() - inicio) / janelaMs) + ')'
    }, 1000)
    const parar = () => clearInterval(progresso)

    const consultar = async () => {
      if (Date.now() - inicio > LIMITE_STATUS_MS) {
        parar()
        return entregaSemConfirmacao(ctx, envio.email)
      }
      let s
      try {
        s = await chamar('/email/' + encodeURIComponent(envio.envioId))
      } catch (err) {
        parar()
        return entregaSemConfirmacao(ctx, envio.email)
      }
      if (s.status === 'verificando') return setTimeout(consultar, INTERVALO_STATUS_MS)
      parar()
      if (s.status === 'recusado') return oferecerWhatsapp(ctx, s.motivo)
      if (s.status === 'entregue') return entregue(ctx, s.email)
      return entregaSemConfirmacao(ctx, s.email)
    }
    setTimeout(consultar, INTERVALO_STATUS_MS)
  }

  const linkNaoChegou = ctx =>
    h('button', { class: 'link', type: 'button', onclick: () => oferecerWhatsapp(ctx, null) }, 'Não chegou? Receber pelo WhatsApp')

  function entregue(ctx, email) {
    painel(
      ctx,
      'ok',
      'E-mail entregue',
      h('p', null, 'Enviamos para ' + email + '. Confira a caixa de entrada e também o spam.'),
      ctx.p.whatsapp ? linkNaoChegou(ctx) : null
    )
  }

  function entregaSemConfirmacao(ctx, email) {
    painel(
      ctx,
      'ok',
      'E-mail enviado',
      h('p', null, 'Enviamos para ' + email + '. Se não aparecer em alguns minutos, olhe o spam ou receba pelo WhatsApp.'),
      ctx.p.whatsapp ? linkNaoChegou(ctx) : null
    )
  }

  /* ----------------------------- WHATSAPP ----------------------------- */

  // O e-mail mascarado já aparece no cartão; aqui só explica o erro de digitação.
  function detalheDoEmail(ctx, motivo, sugestao) {
    if (motivo !== 'digitacao' || !sugestao || !ctx.p.email) return null
    const final = ctx.p.email.mascarado.split('@')[1]
    return 'Ele termina em @' + final + ' (o certo seria @' + sugestao + '?). Por segurança, só enviamos para o que está no pedido.'
  }

  function tituloDoMotivo(motivo) {
    if (!motivo) return 'Receber pelo WhatsApp'
    if (motivo === 'sem_email') return 'Pedido sem e-mail'
    if (motivo === 'digitacao' || motivo === 'formato') return 'E-mail com erro'
    return 'O e-mail não chegou'
  }

  function oferecerWhatsapp(ctx, motivo, sugestao) {
    ctx.acoes.replaceChildren()
    const explicacao = motivo ? MOTIVOS[motivo] || MOTIVOS.nao_entregue : null
    const detalhe = detalheDoEmail(ctx, motivo, sugestao)
    const titulo = tituloDoMotivo(motivo)

    if (!ctx.p.whatsapp) {
      painel(
        ctx,
        'problema',
        titulo,
        explicacao && h('p', null, explicacao),
        detalhe && h('p', null, detalhe),
        h('p', null, 'Este pedido não tem WhatsApp cadastrado. Fale com a gente que enviamos para você.')
      )
      ctx.acoes.append(botaoAtendimento(ctx))
      return
    }

    const final4 = ctx.p.whatsapp.slice(-4)
    painel(
      ctx,
      motivo ? 'problema' : '',
      titulo,
      explicacao && h('p', null, explicacao),
      detalhe && h('p', null, detalhe),
      h('p', null, 'Podemos enviar para o WhatsApp cadastrado no pedido, terminado em ' + final4 + ':'),
      h('p', { class: 'numero' }, ctx.p.whatsapp)
    )
    ctx.acoes.append(
      h('button', { class: 'btn', type: 'button', onclick: () => enviarWhatsapp(ctx) }, 'Sim, enviar no WhatsApp'),
      h('button', { class: 'btn linha', type: 'button', onclick: () => naoEMeuNumero(ctx) }, 'Não é meu número')
    )
  }

  function naoEMeuNumero(ctx) {
    ctx.acoes.replaceChildren(botaoAtendimento(ctx))
    painel(ctx, '', 'Esse número não é seu?', h('p', null, 'Fale com a gente pelo WhatsApp do atendimento e confirmamos os seus dados.'))
  }

  async function enviarWhatsapp(ctx) {
    ctx.acoes.replaceChildren()
    painel(ctx, '', 'Enviando...', h('p', null, 'Mandando para o WhatsApp ' + ctx.p.whatsapp + '.'))
    try {
      const r = await postar('/whatsapp', { ref: ctx.p.ref })
      painel(ctx, 'ok', 'Enviado no WhatsApp', h('p', null, 'Pronto! O comprovante foi para o WhatsApp ' + r.whatsapp + '. Abra a conversa e toque no link.'))
    } catch (err) {
      painel(ctx, 'problema', 'Não deu certo', h('p', null, err.message))
      ctx.acoes.append(botaoAtendimento(ctx))
    }
  }

  function botaoTentarDeNovo(ctx) {
    return h('button', { class: 'btn linha', type: 'button', onclick: () => enviarEmail(ctx) }, 'Tentar de novo')
  }

  function botaoAtendimento(ctx) {
    return h(
      'a',
      {
        class: 'btn',
        target: '_blank',
        rel: 'noopener',
        href: linkAtendimento(
          'Olá! Preciso do comprovante do meu pedido do devocional' +
            (ctx.p.dataCompra ? ' (compra de ' + dataBr(ctx.p.dataCompra) + ')' : '') +
            (ctx.p.primeiroNome ? ', no nome de ' + ctx.p.primeiroNome : '') + '.'
        )
      },
      'Falar com o atendimento'
    )
  }
})()
