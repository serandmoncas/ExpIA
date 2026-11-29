import { describe, it, expect } from 'vitest'
import { pickSample } from '@/scripts/radar/eval-sample'
import type { ArchivedItem } from '@/scripts/radar/archive'

const item = (i: number, extra: Partial<ArchivedItem> = {}): ArchivedItem => ({
  title: `Ítem ${i}`,
  url: `https://ejemplo.com/${i}`,
  source: 'fuente',
  publishedAt: '2026-11-28T10:00:00.000Z',
  excerpt: `Extracto ${i}`,
  topics: ['llm'],
  terms: [],
  eje: null,
  taggedAt: null,
  ...extra,
})

const many = Array.from({ length: 50 }, (_, i) => item(i))

describe('pickSample', () => {
  it('guarda la URL normalizada, como weekFromArchive en producción', () => {
    const out = pickSample([item(9, { url: 'https://ejemplo.com/9?utm_source=x#frag' })], new Set(), { size: 30, seed: 1 })
    expect(out[0].url).toBe('https://ejemplo.com/9')
  })

  it('excluye ítems sembrados y URLs ya informadas', () => {
    const archive = [item(1, { seeded: true }), item(2), item(3, { url: 'https://ejemplo.com/3?utm_source=x' })]
    const seen = new Set(['https://ejemplo.com/3'])
    const urls = pickSample(archive, seen, { size: 30, seed: 1 }).map((i) => i.url)
    expect(urls).toEqual(['https://ejemplo.com/2'])
  })

  it('la misma semilla da la misma muestra y otra semilla cambia el orden', () => {
    const a = pickSample(many, new Set(), { size: 30, seed: 7 }).map((i) => i.url)
    const b = pickSample(many, new Set(), { size: 30, seed: 7 }).map((i) => i.url)
    const c = pickSample(many, new Set(), { size: 30, seed: 8 }).map((i) => i.url)
    expect(a).toEqual(b)
    expect(c).not.toEqual(a)
  })

  it('devuelve como máximo size ítems sin URLs repetidas y solo campos de RawItem', () => {
    const dupes = [...many, item(0, { title: 'Duplicado' })]
    const out = pickSample(dupes, new Set(), { size: 30, seed: 3 })
    expect(out).toHaveLength(30)
    expect(new Set(out.map((i) => i.url)).size).toBe(30)
    expect(Object.keys(out[0]).sort()).toEqual(['excerpt', 'publishedAt', 'source', 'title', 'url'])
  })
})
