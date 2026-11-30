import { expect, test } from 'claude-code/testing'
import { aoComecar, aoEscrever, aoPingar, aoTerminar, aplicar, decidir, hora, lerPedido, novo, situacao } from '../hooks/regras'
import type { Estado, Resultado } from '../hooks/regras'

const MIN = 60_000
const H = 60 * MIN
const T0 = 1_000_000_000
const BOM: Resultado = { ok: true, leu: 300_000, gravou: 4, motivo: '' }
const parada = (tokens = 300_000): Estado => aoTerminar(aoComecar(novo()), T0, tokens)

// Anda de 10 em 10 segundos, como o mod, e devolve os minutos em que pingou.
function correr(e: Estado, ate: number, r: Resultado = BOM): { pings: number[]; fim: Estado } {
  const pings: number[] = []
  for (let t = T0; t <= T0 + ate; t += 10_000) {
    const d = decidir(e, t)
    if (d.acao === 'parar') e = { ...e, parado: d.motivo }
    if (d.acao === 'ping') {
      pings.push(Math.round((t - T0) / MIN))
      e = aoPingar(e, r, t)
    }
  }
  return { pings, fim: e }
}

test('automático: pinga aos 55, 110 e 165 min e para no limite de 3 horas', async () => {
  const { pings, fim } = correr(parada(), 12 * H)
  expect(pings).toEqual([55, 110, 165])
  expect(fim.parado).toContain('limite')
})

test('conversa pequena: o automático não age; com /sleep, age', async () => {
  expect(correr(parada(50_000), 4 * H).pings).toEqual([])
  const pedido = aplicar(parada(50_000), lerPedido('2h'), T0 + MIN).estado
  expect(correr(pedido, 4 * H).pings).toEqual([55, 110])
})

test('/sleep 10h: dez pings, e nenhum depois', async () => {
  const e = aplicar(parada(), lerPedido('10h'), T0).estado
  expect(correr(e, 24 * H).pings.length).toBe(10)
})

test('resposta em andamento ou nenhuma resposta ainda: nada', async () => {
  expect(decidir(aoComecar(parada()), T0 + 56 * MIN).acao).toBe('nada')
  expect(decidir(novo(), T0).acao).toBe('nada')
})

test('o PC dormiu e passou da hora: para em vez de regravar a conversa', async () => {
  const d = decidir(parada(), T0 + 70 * MIN)
  expect(d.acao).toBe('parar')
})

test('ping que voltou frio para a pausa; falha tenta de novo uma vez e para', async () => {
  const frio = correr(parada(), 6 * H, { ok: true, leu: 2_000, gravou: 300_000, motivo: '' })
  expect(frio.pings).toEqual([55])
  expect(frio.fim.parado).toContain('esfriado')
  const ruim = correr(parada(), 6 * H, { ok: false, leu: 0, gravou: 0, motivo: 'api-error' })
  expect(ruim.pings).toEqual([55, 56])
  expect(ruim.fim.parado).toContain('falharam')
})

test('/sleep off vale até a próxima mensagem, também quando dado durante a resposta', async () => {
  const e = aplicar(parada(), lerPedido('off'), T0).estado
  expect(correr(e, 4 * H).pings).toEqual([])
  const durante = aoTerminar(aplicar(aoComecar(parada()), lerPedido('off'), T0).estado, T0, 300_000)
  expect(correr(durante, 4 * H).pings).toEqual([])
  const depois = aoTerminar(aoComecar(aoEscrever(e)), T0, 300_000)
  expect(correr(depois, 4 * H).pings).toEqual([55, 110, 165])
})

test('/sleep dado durante a resposta vale pra pausa que começa; escrever volta ao automático', async () => {
  const durante = aplicar(aoComecar(parada()), lerPedido('6h'), T0).estado
  const e = aoTerminar(durante, T0, 300_000)
  expect(correr(e, 12 * H).pings).toEqual([55, 110, 165, 220, 275, 330])
  expect(aoEscrever(e).pedido).toBe(false)
})

test('/sleep conta a partir de agora, e com o cache frio não liga', async () => {
  const e = aplicar(parada(), lerPedido('2h'), T0 + 30 * MIN).estado
  expect(e.limiteMs).toBe(150 * MIN)
  const frio = aplicar(parada(), lerPedido('2h'), T0 + 61 * MIN)
  expect(frio.estado.pedido).toBe(false)
  expect(frio.texto).toContain('já esfriou')
})

test('/sleep diz até que horas, e avisa quando o máximo cortou', async () => {
  const livre = aplicar(parada(), lerPedido('2h'), T0 + 30 * MIN).texto
  expect(livre).toContain(`por até 2h (até as ${hora(T0 + 150 * MIN)})`)
  const cortado = aplicar(parada(), lerPedido('10h'), T0 + 32 * MIN).texto
  expect(cortado).toContain(`por até 9h28 (até as ${hora(T0 + 10 * H)}, o máximo`)
  expect(situacao(parada(), T0 + MIN)).toContain(`até as ${hora(T0 + 3 * H)}, automático`)
})

test('lê o pedido', async () => {
  const ms = (t: string) => {
    const p = lerPedido(t)
    return p.tipo === 'tempo' ? p.ms / MIN : p.tipo
  }
  expect(ms('8h')).toBe(480)
  expect(ms(' 8 ')).toBe(480)
  expect(ms('2h30')).toBe(150)
  expect(ms('2h 30min')).toBe(150)
  expect(ms('1,5h')).toBe(90)
  expect(ms('90min')).toBe(90)
  expect(ms('3 horas')).toBe(180)
  expect(ms('20h')).toBe(600)
  expect(ms('off')).toBe('nao')
  expect(ms('OFF')).toBe('nao')
  expect(ms('não')).toBe('nao')
  expect(ms('nao')).toBe('nao')
  expect(ms('')).toBe('estado')
  expect(ms('amanhã')).toBe('invalido')
  expect(ms('0h')).toBe('invalido')
})

test('o comando responde no mod, sem passar pelo modelo', async ($, on) => {
  on('command.register', () => ({ value: { command: 'sleep' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('clock.now', () => ({ value: T0 }))
  const r: any = await $.command.run({ command: 'sleep', args: 'amanhã' } as never)
  expect(r.text).toContain('Não entendi')
})
