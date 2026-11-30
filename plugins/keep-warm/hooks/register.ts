// Keep warm.
//
// Uma conversa grande parada por mais de 1 hora perde o cache, e a mensagem
// seguinte regrava tudo. Um ping relê a conversa do cache por uma fração do
// preço e renova a 1 hora. Este mod manda um ping aos 55 minutos de pausa e
// repete: sozinho até 3 horas, até 10 com o comando /sleep.
//
// O ping é `$.model.fork`: repete o último pedido da conversa com uma linha
// curta no fim. Não entra na conversa e não lê arquivo nenhum.

import type { EngineInterface, Register } from 'claude-code'
import { aoComecar, aoEscrever, aoPingar, aoTerminar, aplicar, decidir, duracao, hora, lerPedido, novo } from './regras'
import type { Resultado } from './regras'

const PING = 'Reply with the single word: ok'
const CONFERE_MS = 10_000
const MAX_HISTORICO = 12

// O que chega sem você ter escrito: não encerra o pedido do /sleep.
const DE_FUNDO = new Set(['task-notification', 'scheduled-trigger', 'peer', 'peer-send-message', 'projects-relay', 'channel', 'coordinator', 'observer', 'observer-activity', 'auto-continuation'])

// Somem numa recarga do mod; aí o relógio recomeça na próxima resposta.
let estado = novo()
let pingando = false
// Muda a cada resposta: um ping que volta depois disso não mexe no estado.
let volta = 0
let ligado = false
let escreveu = false
// Os pings desta pausa e os da última pausa que teve algum.
let historico: string[] = []
let anterior: string[] = []

const mil = (n: number) => (n < 1000 ? String(n) : `${Math.round(n / 1000)} mil`)

function avisar($: EngineInterface, texto: string): void {
  try {
    $.ui.toast(texto)
  } catch {
    // O aviso é só um aviso.
  }
}

async function pingar($: EngineInterface, agora: number): Promise<void> {
  const minha = volta
  // Se uma resposta começar antes de o ping voltar, ele ainda é desta pausa.
  const lista = historico
  const fim = estado.fim
  let r: Resultado
  try {
    const f = await $.model.fork({ prompt: PING })
    const uso = 'usage' in f ? f.usage : undefined
    r = {
      ok: f.isAnswered || f.reason === 'empty-reply',
      leu: uso?.cache_read_input_tokens ?? 0,
      gravou: uso?.cache_creation_input_tokens ?? 0,
      motivo: f.isAnswered ? '' : f.reason,
    }
  } catch (erro) {
    r = { ok: false, leu: 0, gravou: 0, motivo: String(erro).slice(0, 80) }
  }
  const conta = r.ok ? `leu ${mil(r.leu)}, gravou ${mil(r.gravou)}` : `falhou (${r.motivo})`
  lista.push(`${hora(agora)} (parada há ${duracao(agora - fim)}): ${conta}`)
  if (lista.length > MAX_HISTORICO) lista.shift()
  avisar($, `Keep warm: ping às ${hora(agora)}, ${conta}.`)
  if (minha === volta) estado = aoPingar(estado, r, agora)
}

async function conferir($: EngineInterface): Promise<void> {
  if (pingando) return
  const agora = await $.clock.now()
  const d = decidir(estado, agora)
  if (d.acao === 'parar') estado = { ...estado, parado: d.motivo }
  if (d.acao !== 'ping') return
  pingando = true
  try {
    await pingar($, agora)
  } finally {
    pingando = false
  }
}

async function ligar($: EngineInterface): Promise<void> {
  if (ligado) return
  ligado = true
  // O relógio primeiro: sem o comando, o automático ainda funciona.
  $.clock.every(CONFERE_MS, () => {
    void conferir($).catch(() => undefined)
  })
  await $.command.register({
    name: 'sleep',
    description: 'Mantém o cache desta conversa quente enquanto você demora. "/sleep 8h" estende (até 10h), "/sleep off" desliga nesta pausa, "/sleep" mostra como está.',
    argumentHint: '[8h | 90min | off]',
    immediate: true,
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const resultado = await next(e)
    await ligar($).catch(() => undefined)
    return resultado
  })

  on('prompt.submit', async ($, e, next) => {
    const doMod = e.text.trim().toLowerCase().startsWith('/sleep')
    if (!doMod && !DE_FUNDO.has(e.origin?.kind ?? '')) escreveu = true
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    // O turno de um subagente não mexe no cache da conversa.
    if ((e as { agentId?: string }).agentId === undefined) {
      await ligar($).catch(() => undefined)
      volta += 1
      // Só aqui, e não ao enviar: um comando de outro plugin também é enviado, mas
      // não vira resposta nem renova o cache, e não pode cancelar o /sleep.
      if (escreveu) {
        escreveu = false
        estado = aoEscrever(estado)
        if (historico.length > 0) anterior = historico
        historico = []
      }
      estado = aoComecar(estado)
    }
    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const resultado = await next(e)
    if (e.agentId === undefined) {
      try {
        const { context } = await $.session.usage()
        volta += 1
        estado = aoTerminar(estado, await $.clock.now(), context.tokens ?? 0)
      } catch {
        // Sem saber o tamanho da conversa, nesta pausa não pinga.
      }
    }
    return resultado
  })

  on('command.run', { command: 'sleep' }, async ($, e) => {
    const r = aplicar(estado, lerPedido(e.args), await $.clock.now())
    estado = r.estado
    const linhas = [r.texto]
    if (historico.length > 0) linhas.push('', 'Pings desta pausa:', ...historico.map(h => `- ${h}`))
    if (anterior.length > 0) linhas.push('', 'Pings da pausa anterior:', ...anterior.map(h => `- ${h}`))
    return { text: linhas.join('\n') }
  })
}
