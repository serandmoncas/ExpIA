import { describe, it, expect } from 'vitest'
import type { ArchivedItem } from '@/scripts/radar/archive'
import { contarTrabajo, candidatosTrabajo, MAX_CANDIDATOS_TRABAJO, type TrabajoCandidato, type ConteosTrabajo } from '@/scripts/radar/trabajo'
import { validateTrabajo } from '@/scripts/radar/validate'
import type { Judgement } from '@/scripts/radar/judge'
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
  it('candidatos: con tope, las fuentes se ordenan por su pieza más nueva', () => {
    const vieja = mk('a', 5, ['roles'])
    const nueva = mk('b', 1, ['roles'])
    const out = candidatosTrabajo([vieja, nueva], new Set(), NOW, 1)
    expect(out.map((c) => c.url)).toEqual([nueva.url])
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

describe('validateTrabajo', () => {
  const cand = (n: number, subtemas: TrabajoSubtema[] = ['revision']): TrabajoCandidato => ({
    title: `Título ${n}`, url: `https://c.com/${n}`, source: 'ana', publishedAt: '2026-12-23T10:00:00.000Z', subtemas,
  })
  const conteos = (): ConteosTrabajo => contarTrabajo([], NOW)
  const withCounts = (revisionPiezas7: number): ConteosTrabajo => {
    const c = conteos()
    c.subtemas.revision.piezas[7] = revisionPiezas7
    return c
  }
  type In = NonNullable<Judgement['trabajo']>
  const pieza = (n: number, o: Partial<In['items'][number]> = {}): In['items'][number] => ({ url: `https://c.com/${n}`, subtema: 'revision', summary: 'Revela algo.', ...o })
  const ctx = (o: Partial<{ candidatos: TrabajoCandidato[]; conteos: ConteosTrabajo; itemUrls: Set<string> }> = {}) => ({
    candidatos: [cand(1), cand(2), cand(3, ['harness']), cand(4)], conteos: withCounts(14), itemUrls: new Set<string>(), ...o,
  })
  const t = (items: In['items'], lectura = 'Se habló de revisión.'): In => ({ lectura, items })

  it('descarta url fuera de candidatos, subtema que la pieza no tiene, summary > 280 y duplicados', () => {
    const r = validateTrabajo(t([
      pieza(1), pieza(2), pieza(1), pieza(99), pieza(3, { subtema: 'revision' }), pieza(4, { summary: 'x'.repeat(281) }),
    ]), ctx())
    expect(r.section!.items.map((i) => i.url)).toEqual(['https://c.com/1', 'https://c.com/2'])
    expect(r.discarded).toHaveLength(4)
    expect(r.discarded.join('\n')).toContain('https://c.com/99')
  })
  it('descarta la pieza si ya está en los ítems técnicos', () => {
    const r = validateTrabajo(t([pieza(1), pieza(2), pieza(4)]), ctx({ itemUrls: new Set(['https://c.com/1']) }))
    expect(r.section!.items.map((i) => i.url)).toEqual(['https://c.com/2', 'https://c.com/4'])
    expect(r.discarded.some((d) => d.includes('https://c.com/1'))).toBe(true)
  })
  it('si quedan menos de 2 piezas, section es null', () => {
    const r = validateTrabajo(t([pieza(1), pieza(99)]), ctx())
    expect(r.section).toBeNull()
    expect(r.discarded.length).toBeGreaterThan(0)
  })
  it('null del modelo da section null sin descartes', () => {
    expect(validateTrabajo(null, ctx())).toEqual({ section: null, discarded: [] })
  })
  it('descarta la sección si la lectura tiene un número que no aparece en conteos', () => {
    const r = validateTrabajo(t([pieza(1), pieza(2)], 'Revisión subió a 23 piezas.'), ctx())
    expect(r.section).toBeNull()
    expect(r.discarded.join('\n')).toContain('23')
    const ok = validateTrabajo(t([pieza(1), pieza(2)], 'Revisión sumó 14 piezas.'), ctx())
    expect(ok.section).not.toBeNull()
  })
  it('el largo de la ventana (8 semanas) es una cifra válida aunque history sea menor', () => {
    const r = validateTrabajo(t([pieza(1), pieza(2)], 'En las últimas 8 semanas creció la revisión.'), ctx())
    expect(r.section).not.toBeNull()
    expect(conteos().history).toBeLessThan(8)
  })
  it('lectura > 400 descarta la sección', () => {
    const r = validateTrabajo(t([pieza(1), pieza(2)], 'a'.repeat(401)), ctx())
    expect(r.section).toBeNull()
    expect(r.discarded.length).toBe(1)
  })
  it('copia title, source y publishedAt del candidato', () => {
    const r = validateTrabajo(t([pieza(1, { url: 'https://c.com/1?utm_source=x' }), pieza(3, { subtema: 'harness' })]), ctx())
    expect(r.section!.items[0]).toEqual({
      title: 'Título 1', url: 'https://c.com/1', source: 'ana', publishedAt: '2026-12-23', subtema: 'revision', summary: 'Revela algo.',
    })
    expect(r.section!.lectura).toBe('Se habló de revisión.')
  })
})
