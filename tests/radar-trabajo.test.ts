import { describe, it, expect } from 'vitest'
import type { ArchivedItem } from '@/scripts/radar/archive'
import { contarTrabajo, candidatosTrabajo, MAX_CANDIDATOS_TRABAJO } from '@/scripts/radar/trabajo'
import type { TrabajoSubtema } from '@/lib/content/enums'

const NOW = new Date('2026-12-25T12:00:00Z')
const DAY = 24 * 3600 * 1000
let n = 0
const mk = (source: string, daysAgo: number, trabajo?: TrabajoSubtema[], over: Partial<ArchivedItem> = {}): ArchivedItem => ({
  title: `t${n}`, url: `https://x.com/${n++}`, source, publishedAt: new Date(NOW.getTime() - daysAgo * DAY).toISOString(),
  excerpt: '', topics: [], terms: [], eje: null, taggedAt: null, ...(trabajo ? { trabajo } : {}), ...over,
})

describe('contarTrabajo', () => {
  it('cuenta piezas y fuentes distintas por subtema y semana', () => {
    const c = contarTrabajo([mk('ana', 1, ['revision']), mk('ana', 2, ['revision']), mk('beto', 3, ['revision'])], NOW)
    expect(c.subtemas.revision.piezas).toHaveLength(8)
    expect(c.subtemas.revision.piezas[7]).toBe(3)
    expect(c.subtemas.revision.fuentes[7]).toBe(2)
  })
  it('una pieza con dos subtemas cuenta en ambos', () => {
    const c = contarTrabajo([mk('ana', 1, ['revision', 'harness'])], NOW)
    expect(c.subtemas.revision.piezas[7]).toBe(1)
    expect(c.subtemas.harness.piezas[7]).toBe(1)
  })
  it('total cuenta todas las piezas no sembradas de la semana, traten o no de trabajo', () => {
    const c = contarTrabajo([mk('ana', 1, ['revision']), mk('ana', 2, []), mk('beto', 3), mk('beto', 10, ['roles'])], NOW)
    expect(c.total[7]).toBe(3)
    expect(c.total[6]).toBe(1)
  })
  it('ignora piezas seeded y piezas sin trabajo en subtemas', () => {
    const c = contarTrabajo([mk('ana', 1, ['revision'], { seeded: true }), mk('ana', 1, []), mk('ana', 1)], NOW)
    expect(c.subtemas.revision.piezas[7]).toBe(0)
    expect(c.total[7]).toBe(2)
  })
  it('history son las semanas desde la pieza no sembrada más vieja, con tope en 8', () => {
    expect(contarTrabajo([], NOW).history).toBe(0)
    expect(contarTrabajo([mk('a', 22), mk('a', 100, [], { seeded: true })], NOW).history).toBe(3)
    expect(contarTrabajo([mk('a', 200)], NOW).history).toBe(8)
  })
})

describe('candidatosTrabajo', () => {
  it('candidatos: solo de los últimos 8 días, con subtemas, no sembrados y no vistos', () => {
    const ok = mk('ana', 2, ['roles'])
    const visto = mk('ana', 2, ['roles'])
    const out = candidatosTrabajo(
      [ok, visto, mk('ana', 9, ['roles']), mk('ana', 2, []), mk('ana', 2), mk('ana', 2, ['roles'], { seeded: true })],
      new Set([visto.url]), NOW,
    )
    expect(out.map((c) => c.url)).toEqual([ok.url])
    expect(out[0].subtemas).toEqual(['roles'])
  })
  it('candidatos: con más de max, alterna fuentes', () => {
    const items = ['a', 'b', 'c'].flatMap((s, si) => Array.from({ length: 20 }, (_, i) => mk(s, 1 + si * 0.01 + i * 0.05, ['harness'])))
    const out = candidatosTrabajo(items, new Set(), NOW)
    expect(MAX_CANDIDATOS_TRABAJO).toBe(50)
    expect(out).toHaveLength(50)
    const counts = ['a', 'b', 'c'].map((s) => out.filter((c) => c.source === s).length)
    expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1)
  })
})
