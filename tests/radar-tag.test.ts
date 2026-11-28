import { describe, it, expect } from 'vitest'
import { normalizeTerm, tagItems, TAG_MODEL } from '@/scripts/radar/tag'
import type { ArchivedItem } from '@/scripts/radar/archive'
import type { JudgeClient } from '@/scripts/radar/judge'

const NOW = new Date('2026-11-28T10:00:00.000Z')
const mk = (n: number): ArchivedItem => ({
  title: `t${n}`, url: `https://x.example/${n}`, source: 's', publishedAt: '2026-11-27T00:00:00.000Z', excerpt: '',
  topics: [], terms: [], eje: null, taggedAt: null,
})
type Tagged = { url: string; topics: string[]; terms: string[]; eje: string | null }

function fake(handler: (params: Record<string, unknown>, call: number) => { stop_reason?: string; parsed_output: { items: Tagged[] } | null }) {
  const calls: Record<string, unknown>[] = []
  const client = {
    beta: { messages: { parse: async (p: Record<string, unknown>) => { calls.push(p); return { stop_reason: 'end_turn', ...handler(p, calls.length) } } } },
  } as unknown as JudgeClient
  return { client, calls }
}

describe('normalizeTerm', () => {
  it('unifica mayúsculas, tildes y espacios', () => {
    for (const t of ['Fábricas de software', 'fabricas  de software ', 'FÁBRICAS DE SOFTWARE']) expect(normalizeTerm(t)).toBe('fabricas de software')
  })
  it('devuelve vacío si está vacío o supera 60 caracteres', () => {
    expect(normalizeTerm('   ')).toBe('')
    expect(normalizeTerm('a'.repeat(61))).toBe('')
  })
})

describe('tagItems', () => {
  it('descarta topics inexistentes, limita a 4, normaliza términos y valida eje', async () => {
    const { client } = fake(() => ({ parsed_output: { items: [{ url: mk(1).url, topics: ['a', 'zzz', 'b', 'c', 'd', 'e'], terms: ['Ágil ', 'agil', '', 'Uno', 'Dos', 'Tres'], eje: 'inventado' }] } }))
    const [r] = await tagItems(client, [mk(1)], ['a', 'b', 'c', 'd', 'e'], NOW)
    expect(r.topics).toEqual(['a', 'b', 'c', 'd'])
    expect(r.terms).toEqual(['agil', 'uno', 'dos'])
    expect(r.eje).toBeNull()
    expect(r.taggedAt).toBe(NOW.toISOString())
  })
  it('conserva un eje válido', async () => {
    const { client } = fake(() => ({ parsed_output: { items: [{ url: mk(1).url, topics: [], terms: [], eje: 'herramientas' }] } }))
    expect((await tagItems(client, [mk(1)], [], NOW))[0].eje).toBe('herramientas')
  })
  it('ignora URLs que no estaban en la entrada', async () => {
    const { client } = fake(() => ({ parsed_output: { items: [{ url: 'https://otra.example/x', topics: ['a'], terms: [], eje: null }] } }))
    const out = await tagItems(client, [mk(1)], ['a'], NOW)
    expect(out).toHaveLength(1)
    expect(out[0].url).toBe(mk(1).url)
    expect(out[0].taggedAt).toBeNull()
  })
  it('con un lote que falla devuelve esos ítems sin etiquetar y etiqueta los demás', async () => {
    const items = Array.from({ length: 150 }, (_, i) => mk(i))
    const { client } = fake((p, call) => {
      if (call === 2) throw new Error('boom')
      const urls = [...JSON.stringify(p.messages).matchAll(/https:\/\/x\.example\/\d+/g)].map((m) => m[0])
      return { parsed_output: { items: [...new Set(urls)].map((url) => ({ url, topics: ['a'], terms: [], eje: null })) } }
    })
    const out = await tagItems(client, items, ['a'], NOW)
    expect(out).toHaveLength(150)
    expect(out.slice(0, 100).every((i) => i.taggedAt === NOW.toISOString() && i.topics[0] === 'a')).toBe(true)
    expect(out.slice(100).every((i) => i.taggedAt === null && i.topics.length === 0)).toBe(true)
  })
  it('trata refusal y falta de parsed_output como fallo del lote', async () => {
    const { client } = fake(() => ({ stop_reason: 'refusal', parsed_output: null }))
    expect((await tagItems(client, [mk(1)], ['a'], NOW))[0].taggedAt).toBeNull()
  })
  it('llama al modelo TAG_MODEL', async () => {
    const { client, calls } = fake(() => ({ parsed_output: { items: [] } }))
    await tagItems(client, [mk(1)], ['a'], NOW)
    expect(calls[0].model).toBe(TAG_MODEL)
    expect(TAG_MODEL).toBe('claude-haiku-5-5')
  })
})
