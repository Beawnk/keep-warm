// As regras do keep-warm, sem nada do Claude Code: quando pingar, quando
// parar e o que o usuário pediu. Quem chama é o register.ts.

const MIN = 60_000
const HORA = 60 * MIN

// O cache da conversa dura 1 hora desde a última leitura.
export const VIDA_MS = HORA
// O ping sai 5 minutos antes de esfriar.
export const PING_MS = 55 * MIN
// Perto demais da 1 hora (o PC dormiu, o app travou) o cache pode já estar
// frio, e um ping regravaria a conversa inteira: melhor não pingar.
export const TARDE_MS = VIDA_MS - 30_000
export const AUTO_MS = 3 * HORA
export const MAXIMO_MS = 10 * HORA
// Abaixo disto, deixar esfriar custa pouco: o automático não age.
export const GRANDE = 100_000
export const MAX_FALHAS = 2
export const REPETE_MS = MIN

export type Estado = {
  // Uma resposta está em andamento.
  rodando: boolean
  // Quando a última resposta terminou; 0 se não houve nenhuma desde que o mod carregou.
  fim: number
  // A última vez que o cache foi lido: o fim da resposta ou o último ping.
  quente: number
  // Tokens da conversa.
  tokens: number
  // Até quando pingar, contado de `fim`.
  limiteMs: number
  // Pedido com /sleep: vale também em conversa pequena.
  pedido: boolean
  // Por que parou nesta pausa; vazio se não parou.
  parado: string
  falhas: number
  repetirEm: number
  // O app reabriu nesta conversa: a última leitura do cache antes disso. 0 se não
  // reabriu, ou se já houve resposta depois.
  reaberto: number
}

export const novo = (): Estado => ({
  rodando: false,
  fim: 0,
  quente: 0,
  tokens: 0,
  limiteMs: AUTO_MS,
  pedido: false,
  parado: '',
  falhas: 0,
  repetirEm: 0,
  reaberto: 0,
})

// O que fica guardado de uma conversa, pra depois de uma recarga do mod.
export type Guardado = { estado: Estado; historico: string[]; anterior: string[] }

// O que vale quando o mod carrega. `mesmoProcesso`: já houve resposta nesta
// conversa desde que o app abriu, então foi só o mod que recarregou, e o ping
// ainda tem o que repetir. Senão o app reabriu: não dá pra pingar antes da
// próxima resposta, e só fica a hora em que o cache esfria.
export function retomar(g: Guardado | undefined, mesmoProcesso: boolean): Guardado {
  const limpo: Guardado = { estado: novo(), historico: [], anterior: [] }
  if (g === undefined) return limpo
  if (mesmoProcesso) return g
  return { ...limpo, estado: { ...novo(), reaberto: g.estado.quente } }
}

// Conversa guardada há mais de um dia: o cache já esfriou faz tempo.
export const velho = (g: Guardado, agora: number): boolean => agora - g.estado.quente > 24 * HORA

// O usuário escreveu: o que valia pra pausa anterior acaba.
export const aoEscrever = (e: Estado): Estado => ({ ...e, limiteMs: AUTO_MS, pedido: false, parado: '' })

export const aoComecar = (e: Estado): Estado => ({ ...e, rodando: true, fim: 0, reaberto: 0 })

// `parado` fica: um /sleep off dado durante a resposta vale pra pausa que começa.
export const aoTerminar = (e: Estado, agora: number, tokens: number): Estado => ({
  ...e,
  rodando: false,
  fim: agora,
  quente: agora,
  tokens,
  falhas: 0,
  repetirEm: 0,
})

export type Decisao = { acao: 'nada' } | { acao: 'ping' } | { acao: 'parar'; motivo: string }

export function decidir(e: Estado, agora: number): Decisao {
  if (e.rodando || e.fim === 0 || e.parado !== '') return { acao: 'nada' }
  if (!e.pedido && e.tokens < GRANDE) return { acao: 'nada' }
  const desde = agora - e.quente
  if (desde < PING_MS || agora < e.repetirEm) return { acao: 'nada' }
  if (agora - e.fim > e.limiteMs) return { acao: 'parar', motivo: 'chegou no limite de tempo' }
  if (desde >= TARDE_MS) return { acao: 'parar', motivo: 'passou da hora de pingar (o PC ou o app ficou parado) e o cache esfriou' }
  return { acao: 'ping' }
}

export type Resultado = { ok: boolean; leu: number; gravou: number; motivo: string }

// `enviado`: quando o ping saiu. O prazo do cache conta dali, não da resposta.
export function aoPingar(e: Estado, r: Resultado, enviado: number): Estado {
  if (r.ok && r.gravou > r.leu) return { ...e, parado: 'o cache já tinha esfriado, e o ping regravou a conversa' }
  if (r.ok) return { ...e, quente: enviado, falhas: 0, repetirEm: 0 }
  const falhas = e.falhas + 1
  if (falhas >= MAX_FALHAS) return { ...e, falhas, parado: `${MAX_FALHAS} pings seguidos falharam (${r.motivo})` }
  return { ...e, falhas, repetirEm: enviado + REPETE_MS }
}

export type Pedido = { tipo: 'estado' } | { tipo: 'nao' } | { tipo: 'tempo'; ms: number; cortado: boolean } | { tipo: 'invalido' }

// "8h", "2h30", "1,5h", "90min", "8" (horas), "off" (ou "não"), ou nada.
export function lerPedido(texto: string): Pedido {
  const t = texto.trim().toLowerCase().replace(/\s+/g, '')
  if (t === '') return { tipo: 'estado' }
  if (/^(off|n[aã]o)$/.test(t)) return { tipo: 'nao' }
  let minutos: number | undefined
  const [, h, fracao, m] = /^(\d{1,2})(?:[.,](\d))?(?:h(?:oras?)?(\d{1,2})?(?:m|min)?)?$/.exec(t) ?? []
  if (h !== undefined) minutos = Number(`${h}.${fracao ?? 0}`) * 60 + Number(m ?? 0)
  const [, soMin] = /^(\d{1,3})(?:m|min|minutos?)$/.exec(t) ?? []
  if (soMin !== undefined) minutos = Number(soMin)
  if (minutos === undefined || minutos <= 0) return { tipo: 'invalido' }
  const ms = Math.round(minutos) * MIN
  return { tipo: 'tempo', ms: Math.min(ms, MAXIMO_MS), cortado: ms > MAXIMO_MS }
}

export function duracao(ms: number): string {
  const total = Math.max(0, Math.round(ms / MIN))
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}

// A hora do relógio, pra "9h28" não parecer um horário.
export const hora = (ms: number): string => {
  const d = new Date(ms)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// O que o /sleep faz com o estado, e o que ele responde.
export function aplicar(e: Estado, p: Pedido, agora: number): { estado: Estado; texto: string } {
  if (p.tipo === 'invalido') {
    return { estado: e, texto: 'Não entendi. Use /sleep 8h, /sleep 2h30, /sleep 90min, /sleep off, ou só /sleep pra ver como está.' }
  }
  if (p.tipo === 'estado') return { estado: e, texto: situacao(e, agora) }
  if (p.tipo === 'nao') {
    return { estado: { ...e, parado: 'você pediu' }, texto: 'Certo: sem pings até a sua próxima mensagem. O cache esfria 1 hora depois da última leitura.' }
  }
  const corte = p.cortado ? ' (o máximo)' : ''
  if (e.rodando) {
    return {
      estado: { ...e, limiteMs: p.ms, pedido: true, parado: '' },
      texto: `Certo: quando esta resposta terminar, mantenho a conversa quente por até ${duracao(p.ms)}${corte}.`,
    }
  }
  if (e.fim === 0) {
    return { estado: e, texto: `${semResposta(e, agora)} Mande uma mensagem e repita o comando depois da resposta.` }
  }
  if (agora - e.quente >= TARDE_MS) {
    return { estado: e, texto: 'O cache desta conversa já esfriou, e pingar agora regravaria tudo. Mande uma mensagem e repita o comando depois da resposta.' }
  }
  const limiteMs = Math.min(agora - e.fim + p.ms, MAXIMO_MS)
  // O máximo conta desde a última resposta: perto dele, um pedido menor que 10h também é cortado.
  const teto = p.cortado || limiteMs < agora - e.fim + p.ms ? `, o máximo: ${duracao(MAXIMO_MS)} desde a última resposta` : ''
  return {
    estado: { ...e, limiteMs, pedido: true, parado: '' },
    texto: `Certo: mantenho esta conversa quente por até ${duracao(limiteMs - (agora - e.fim))} (até as ${hora(e.fim + limiteMs)}${teto}). Sua próxima mensagem volta pro automático. O app e o PC precisam ficar abertos.`,
  }
}

// Ainda não houve resposta que o mod tenha visto.
function semResposta(e: Estado, agora: number): string {
  if (e.reaberto === 0) return 'Ainda não houve resposta nesta conversa desde que o app abriu ou o mod recarregou.'
  const esfria = e.reaberto + VIDA_MS
  const inicio = 'O app reabriu, e só dá pra pingar depois de uma resposta.'
  return agora < e.reaberto + TARDE_MS
    ? `${inicio} O cache desta conversa fica quente até as ${hora(esfria)}: uma mensagem antes disso renova a 1 hora.`
    : `${inicio} O cache desta conversa já esfriou.`
}

export function situacao(e: Estado, agora: number): string {
  if (e.parado !== '') return `Sem pings nesta pausa: ${e.parado}.`
  if (e.rodando) return 'Resposta em andamento: o relógio começa quando ela terminar.'
  if (e.fim === 0) return semResposta(e, agora)
  if (!e.pedido && e.tokens < GRANDE) {
    return `Conversa pequena (${Math.round(e.tokens / 1000)} mil tokens): o automático só age a partir de ${GRANDE / 1000} mil. /sleep 2h liga mesmo assim.`
  }
  const passou = agora - e.fim
  return `Mantendo quente: parada há ${duracao(passou)}, limite de ${duracao(e.limiteMs)} (até as ${hora(e.fim + e.limiteMs)}${e.pedido ? ', pedido' : ', automático'}), próximo ping em ${duracao(PING_MS - (agora - e.quente))} (às ${hora(e.quente + PING_MS)}).`
}
