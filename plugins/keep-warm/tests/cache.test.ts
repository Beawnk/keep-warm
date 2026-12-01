import { expect, test } from 'claude-code/testing'
import { aoComecar, aoEscrever, aoPingar, aoTerminar, aplicar, decidir, hora, lerPedido, novo, retomar, situacao, velho } from '../hooks/regras'
import type { Estado, Guardado, Resultado } from '../hooks/regras'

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
  expect(r.isTextDisplayOnly).toBe(true)
})

const guardado = (estado: Estado): Guardado => ({ estado, historico: ['10:00: leu 300 mil, gravou 4'], anterior: [] })

test('recarga do mod: continua de onde estava, com o pedido e os pings', async () => {
  const g = guardado(aplicar(parada(), lerPedido('8h'), T0).estado)
  const r = retomar(g, true)
  expect(r).toEqual(g)
  expect(correr(r.estado, 12 * H).pings.length).toBe(8)
  // Recarregou tarde demais: para, em vez de regravar a conversa.
  const d = decidir(r.estado, T0 + 60 * MIN)
  expect(d.acao).toBe('parar')
})

test('app reaberto: não pinga, e diz até quando o cache fica quente', async () => {
  const e = retomar(guardado(aplicar(parada(), lerPedido('8h'), T0).estado), false)
  expect(e.historico).toEqual([])
  expect(e.estado.pedido).toBe(false)
  expect(correr(e.estado, 12 * H).pings).toEqual([])
  expect(situacao(e.estado, T0 + 20 * MIN)).toContain(`quente até as ${hora(T0 + H)}`)
  expect(situacao(e.estado, T0 + 61 * MIN)).toContain('já esfriou')
  const pedido = aplicar(e.estado, lerPedido('8h'), T0 + 20 * MIN)
  expect(pedido.texto).toContain('O app reabriu')
  expect(pedido.texto).toContain('repita o comando')
  // Depois de uma resposta, volta ao normal.
  const depois = aoTerminar(aoComecar(e.estado), T0 + 30 * MIN, 300_000)
  expect(situacao(depois, T0 + 31 * MIN)).toContain('Mantendo quente')
})

test('nada guardado: começa do zero; guardado de mais de um dia é velho', async () => {
  expect(retomar(undefined, true).estado).toEqual(novo())
  expect(situacao(novo(), T0)).toContain('ou o mod recarregou')
  expect(velho(guardado(parada()), T0 + 23 * H)).toBe(false)
  expect(velho(guardado(parada()), T0 + 25 * H)).toBe(true)
})

// O motor: o armazenamento e o ambiente do processo.
const motor = (on: any, loja: Map<string, unknown>, ambiente: Map<string, string>, agora = T0) => {
  on('command.register', () => ({ value: { command: 'sleep' } }))
  on('session.start', (_: unknown, e: any) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'conv-1' }))
  on('session.usage', () => ({ value: { context: { tokens: 300_000 } } }))
  on('clock.now', () => ({ value: agora }))
  on('clock.every', () => ({ value: undefined }))
  on('store.get', (_: unknown, e: any) => ({ value: loja.get(e.key) }))
  on('store.set', (_: unknown, e: any) => (loja.set(e.key, JSON.parse(JSON.stringify(e.value))), { value: undefined }))
  on('store.keys', () => ({ value: [...loja.keys()] }))
  on('store.delete', (_: unknown, e: any) => (loja.delete(e.key), { value: undefined }))
  on('env.get', (_: unknown, e: any) => ({ value: ambiente.get(e.name) }))
  on('env.set', (_: unknown, e: any) => (ambiente.set(e.name, e.value), { value: undefined }))
}
const sleep = async ($: any, args = ''): Promise<string> => ((await $.command.run({ command: 'sleep', args } as never)) as any).text

test('o mod carrega, depois de uma recarga, com o que estava guardado', async ($, on) => {
  const loja = new Map<string, unknown>([
    ['conversa:conv-1', guardado(aplicar(parada(), lerPedido('8h'), T0).estado)],
    ['conversa:antiga', guardado({ ...parada(), quente: T0 - 30 * H })],
    ['conversa:recente', guardado(parada())],
  ])
  motor(on, loja, new Map([['KEEP_WARM_CONVERSA', 'conv-1']]), T0 + 10 * MIN)
  await $.session.start({ cwd: 'X:/projeto' } as never)
  const texto = await sleep($)
  expect(texto).toContain('Mantendo quente')
  expect(texto).toContain('pedido')
  expect(texto).toContain('leu 300 mil')
  expect([...loja.keys()].sort()).toEqual(['conversa:conv-1', 'conversa:recente'])
})

test('o mod carrega, com o app reaberto, e só diz até quando está quente', async ($, on) => {
  const loja = new Map<string, unknown>([['conversa:conv-1', guardado(parada())]])
  motor(on, loja, new Map(), T0 + 10 * MIN)
  await $.session.start({ cwd: 'X:/projeto' } as never)
  expect(await sleep($)).toContain(`quente até as ${hora(T0 + H)}`)
})

test('cada pedido é guardado', async ($, on) => {
  const loja = new Map<string, unknown>()
  motor(on, loja, new Map())
  await $.session.start({ cwd: 'X:/projeto' } as never)
  await sleep($, 'off')
  expect((loja.get('conversa:conv-1') as Guardado).estado.parado).toBe('você pediu')
})
