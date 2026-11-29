import { describe, it, expect } from 'vitest'
import path from 'node:path'
import { loadCatalog } from '@/lib/content/load'
import { runEval, renderEvalMarkdown, type EvalResult } from '@/scripts/radar/eval-run'
import { EMPTY_JUDGEMENT, JudgeError, type Judgement, type JudgeClient } from '@/scripts/radar/judge'
import type { EvalSample } from '@/scripts/radar/eval-sample'
import type { Golden } from '@/scripts/radar/eval-golden'

const catalog = loadCatalog(path.join(process.cwd(), 'content'))
const topic = catalog.nodes[0].id
const now = new Date('2026-11-30T15:00:00.000Z')

const url = (k: number) => `https://ejemplo.com/item-${k}`
const sample: EvalSample = {
  createdAt: '2026-11-29T00:00:00.000Z',
  seed: 1,
  source: 'datos/radar',
  items: Array.from({ length: 30 }, (_, k) => ({ title: `Ítem ${k}`, url: url(k), source: 'fuente', publishedAt: '2026-11-28T10:00:00.000Z', excerpt: `Extracto ${k}` })),
}

// Persona: sí a 0–11, no a 12–29
const golden: Golden = {
  labeledBy: 'Sergio Monsalve',
  labeledAt: '2026-11-30T15:00:00.000Z',
  labels: sample.items.map((it, k) => ({ url: it.url, include: k < 12 })),
}

const pick = (urls: string[]): Judgement => ({
  ...EMPTY_JUDGEMENT,
  items: urls.map((u) => ({ url: u, topics: [topic], relevance: 'medium' as const, summary: 'Resumen.' })),
})

/** Cliente falso: `choose` recibe las URLs del lote y la vuelta (0, 1, …) y devuelve las elegidas. */
function fakeClient(choose: (batch: string[], call: number) => string[] | Error) {
  const batches: string[][] = []
  const client = {
    beta: {
      messages: {
        parse: async (params: { messages: { content: string }[] }) => {
          const text = params.messages[0].content
          const urls = sample.items.map((i) => i.url).filter((u) => text.includes(`"${u}"`))
          batches.push(urls)
          const out = choose(urls, batches.length - 1)
          if (out instanceof Error) throw out
          return { stop_reason: 'end_turn', parsed_output: pick(out) }
        },
      },
    },
  } as unknown as JudgeClient
  return { client, batches }
}

describe('runEval', () => {
  it('con 30 ítems y lotes de 15 hace dos llamadas de 15 ítems', async () => {
    const { client, batches } = fakeClient(() => [])
    await runEval({ client, catalog, sample, golden, now, batchSize: 15 })
    expect(batches.map((b) => b.length)).toEqual([15, 15])
  })

  it('compara la selección validada con las etiquetas, normalizando URLs', async () => {
    // elige 0–9 (una con utm) y además 12 y 13: tp 10, fn 2, fp 2, tn 16
    const chosen = new Set([...Array.from({ length: 10 }, (_, k) => url(k)), url(12), url(13)])
    const { client } = fakeClient((batch) => batch.filter((u) => chosen.has(u)).map((u) => (u === url(3) ? `${u}?utm_source=x` : u)))
    const r = await runEval({ client, catalog, sample, golden, now, batchSize: 15 })
    expect(r.confusion).toEqual({ tp: 10, fp: 2, fn: 2, tn: 16 })
    expect(r.n).toBe(30)
    expect(r.agreement).toBeCloseTo(26 / 30, 10)
    expect(r.disagreements.map((d) => d.url).sort()).toEqual([url(10), url(11), url(12), url(13)].sort())
  })

  it('los ítems sin etiqueta no cuentan en n y se informan en unlabeled', async () => {
    const partial: Golden = { ...golden, labels: golden.labels.slice(0, 25) }
    const { client } = fakeClient(() => [])
    const r = await runEval({ client, catalog, sample, golden: partial, now, batchSize: 15 })
    expect(r.n).toBe(25)
    expect(r.unlabeled).toBe(5)
  })

  it('si un lote falla, la corrida entera falla', async () => {
    const { client } = fakeClient((_, call) => (call === 1 ? new JudgeError('La respuesta no cumple el esquema') : []))
    await expect(runEval({ client, catalog, sample, golden, now, batchSize: 15 })).rejects.toThrow(JudgeError)
  })

  it('con repeat 3 decide por mayoría', async () => {
    // url(0) elegido en 2 de 3 rondas, url(1) en 1 de 3; cada ronda son 2 llamadas
    const { client } = fakeClient((batch, call) => {
      const round = Math.floor(call / 2)
      return batch.filter((u) => (u === url(0) && round < 2) || (u === url(1) && round === 0))
    })
    const r = await runEval({ client, catalog, sample, golden, now, batchSize: 15, repeat: 3 })
    expect(r.runs).toBe(3)
    expect(r.confusion.tp).toBe(1)
  })
})

describe('runEval: repeat inválido', () => {
  it('rechaza repeat que no es un entero positivo', async () => {
    const { client } = fakeClient(() => [])
    await expect(runEval({ client, catalog, sample, golden, now, repeat: Number.NaN })).rejects.toThrow(/repeat/)
    await expect(runEval({ client, catalog, sample, golden, now, repeat: 0 })).rejects.toThrow(/repeat/)
  })
})

describe('renderEvalMarkdown', () => {
  const base: EvalResult = {
    at: now.toISOString(), model: 'claude-opus-5-5', n: 30, unlabeled: 0, runs: 1,
    confusion: { tp: 10, fp: 2, fn: 2, tn: 16 }, agreement: 26 / 30, kappa: 0.7143,
    ci: { low: 0.703, high: 0.947 },
    disagreements: [{ url: url(10), title: 'Ítem 10', human: true, judge: false }],
  }

  it('muestra n, kappa con dos decimales, el intervalo y los desacuerdos', () => {
    const md = renderEvalMarkdown(base)
    expect(md).toContain('n = 30')
    expect(md).toContain('0.71')
    expect(md).toContain('70.3')
    expect(md).toContain('94.7')
    expect(md).toContain('| Ítem 10 |')
  })

  it('escribe n/d cuando kappa no está definido', () => {
    expect(renderEvalMarkdown({ ...base, kappa: null })).toContain('n/d')
  })
})
