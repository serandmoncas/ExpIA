import { describe, it, expect } from 'vitest'
import type { ArchivedItem } from '@/scripts/radar/archive'
import type { Report } from '@/lib/content/types'
import { buildStats, statsForKeys, isCandidate, followUps, pickCandidates, TREND_RULES } from '@/scripts/radar/trends'

const NOW = new Date('2026-12-25T12:00:00Z')
const DAY = 24 * 3600 * 1000
const PEOPLE = new Set(['ana', 'beto', 'carla', 'dani'])
let n = 0
const ago = (days: number) => new Date(NOW.getTime() - days * DAY).toISOString()
const mk = (source: string, daysAgo: number, topics: string[] = [], terms: string[] = [], over: Partial<ArchivedItem> = {}): ArchivedItem => ({
  title: `t${n}`, url: `https://x.com/${n++}`, source, publishedAt: ago(daysAgo), excerpt: '', topics, terms, eje: null, taggedAt: null, ...over,
})
// ancla de historial: un ítem no sembrado de hace 7 semanas
const anchor = () => mk('ana', 49, ['otro'])
const run = (items: ArchivedItem[]) => buildStats([anchor(), ...items], PEOPLE, NOW)
const kindOf = (items: ArchivedItem[], key: string) => {
  const { stats, historyWeeks } = run(items)
  return isCandidate(stats.get(key)!, historyWeeks, NOW)
}
const report = (week: string, trends: Report['trends'] = [], cooled: Report['cooled'] = []) => ({ week, trends, cooled, continuing: [] }) as unknown as Report
const trend = (keys: string[], mentions: number[]) => ({ keys, label: 'Etiqueta', kind: 'nueva', summary: 's', evidence: [], creators: 3, mentions, learn: { videos: [] } }) as unknown as Report['trends'][number]

describe('buildStats / isCandidate', () => {
  it('un término mencionado por 3 referentes en las últimas 2 semanas y nunca antes es "nueva"', () => {
    const items = [mk('ana', 2, [], ['Software Factories']), mk('beto', 5, [], ['software factories']), mk('carla', 9, [], ['software factories'])]
    const { stats, historyWeeks } = run(items)
    expect(historyWeeks).toBe(7)
    expect(isCandidate(stats.get('term:software factories')!, historyWeeks, NOW)).toBe('nueva')
  })

  it('1 mención por semana que pasa a 4 en las últimas 2 es "sube"; 3 por semana antes y 4 después es null', () => {
    const base = [mk('ana', 16, ['n']), mk('ana', 23, ['n']), mk('ana', 30, ['n']), mk('ana', 37, ['n']), mk('ana', 44, ['n'])]
    const rise = [mk('ana', 1, ['n']), mk('beto', 3, ['n']), mk('carla', 8, ['n']), mk('beto', 10, ['n'])]
    expect(kindOf([...base, ...rise], 'node:n')).toBe('sube')
    const dense = Array.from({ length: 18 }, (_, i) => mk('ana', 15 + (i % 6) * 5 + 1, ['m']))
    expect(kindOf([...dense, ...rise.map((x) => ({ ...x, topics: ['m'] }))], 'node:m')).toBeNull()
  })

  it('el ritmo semanal debe duplicarse: estable en 2/semana es null, 1 a 2 es "sube", 2 a 3 es null', () => {
    const weekly = (perWeek: (w: number) => number) =>
      [0, 1, 2, 3, 4, 5, 6, 7].flatMap((w) =>
        Array.from({ length: perWeek(w) }, (_, i) => mk(['ana', 'beto', 'carla'][(w + i) % 3], (7 - w) * 7 + 3 + i * 0.1, ['n'])),
      )
    expect(kindOf(weekly(() => 2), 'node:n')).toBeNull()
    expect(kindOf(weekly((w) => (w < 6 ? 1 : 2)), 'node:n')).toBe('sube')
    expect(kindOf(weekly((w) => (w < 6 ? 2 : 3)), 'node:n')).toBeNull()
  })

  it('Hacker News y GitHub no cuentan como creadores', () => {
    expect(kindOf([mk('hackernews-ai', 1, ['n']), mk('github-ai', 2, ['n']), mk('ana', 3, ['n'])], 'node:n')).toBeNull()
  })

  it('los ítems sembrados no cuentan en mentions pero sí en firstSeen', () => {
    const seeded = mk('blog', 42, ['n'], [], { seeded: true, publishedAt: ago(42).slice(0, 10) })
    const items = [seeded, mk('ana', 1, ['n']), mk('beto', 2, ['n']), mk('carla', 3, ['n'])]
    const { stats, historyWeeks } = run(items)
    const s = stats.get('node:n')!
    expect(s.mentions.reduce((a, b) => a + b, 0)).toBe(3)
    expect(s.firstSeen).toBe(ago(42).slice(0, 10))
    expect(isCandidate(s, historyWeeks, NOW)).not.toBe('nueva')
  })

  it('con 2 semanas de historial el modo es "semana"', () => {
    const items = [mk('ana', 13, ['otro']), mk('ana', 1, ['n']), mk('beto', 2, ['n']), mk('carla', 3, ['n'])]
    const { stats, historyWeeks } = buildStats(items, PEOPLE, NOW)
    expect(historyWeeks).toBe(1)
    expect(isCandidate(stats.get('node:n')!, historyWeeks, NOW)).toBe('semana')
    expect(isCandidate(stats.get('node:otro')!, historyWeeks, NOW)).toBeNull()
  })

  it('los ítems sembrados no cuentan para historyWeeks y los de fuera de 8 semanas no cuentan en mentions', () => {
    const { stats, historyWeeks } = buildStats([mk('blog', 40, ['n'], [], { seeded: true }), mk('ana', 70, ['n']), mk('ana', 3, ['n'])], PEOPLE, NOW)
    expect(historyWeeks).toBe(TREND_RULES.weeks)
    expect(stats.get('node:n')!.mentions.reduce((a, b) => a + b, 0)).toBe(1)
  })

  it('arranque reciente: con 4 semanas de historial el promedio usa solo las semanas con datos (plano 14/semana es null)', () => {
    const items = [mk('ana', 28.5, ['otro'])]
    for (const w of [4, 5, 6, 7]) for (let i = 0; i < 14; i++) items.push(mk(['ana', 'beto', 'carla'][i % 3], (7 - w) * 7 + 1 + i * 0.4, ['n']))
    const { stats, historyWeeks } = buildStats(items, PEOPLE, NOW)
    expect(historyWeeks).toBe(4)
    expect(stats.get('node:n')!.mentions.slice(4)).toEqual([14, 14, 14, 14])
    expect(isCandidate(stats.get('node:n')!, historyWeeks, NOW)).toBeNull()
  })

  it('statsForKeys suma menciones y une creadores sin duplicar', () => {
    const { stats } = run([mk('ana', 1, ['a']), mk('ana', 2, [], ['b']), mk('beto', 2, [], ['b'])])
    const u = statsForKeys(stats, ['node:a', 'term:b'])
    expect(u.mentions[7]).toBe(3)
    expect(u.creators2w.sort()).toEqual(['ana', 'beto'])
  })
})

describe('followUps / pickCandidates', () => {
  const rising = [mk('ana', 1, ['n']), mk('beto', 2, ['n']), mk('carla', 3, ['n']), mk('dani', 4, ['n'])]

  it('una tendencia ya reportada que sigue creciendo va a continuing y queda excluida de los candidatos', () => {
    const { stats, historyWeeks } = run(rising)
    const prev = [report('2026-12-18', [trend(['node:n'], [0, 0, 0, 0, 0, 0, 1, 2])])]
    const f = followUps(prev, stats, historyWeeks, NOW)
    expect(f.continuing).toEqual([{ keys: ['node:n'], label: 'Etiqueta', since: '2026-12-18', creators: 4, mentions: stats.get('node:n')!.mentions }])
    expect(f.cooled).toEqual([])
    expect(pickCandidates(stats, historyWeeks, rising, f.excluded, NOW).map((c) => c.key)).not.toContain('node:n')
    expect(pickCandidates(stats, historyWeeks, rising, new Set(), NOW).map((c) => c.key)).toContain('node:n')
  })

  it('una tendencia que bajó a menos de la mitad va a cooled una sola vez', () => {
    const { stats, historyWeeks } = run([mk('ana', 1, ['n'])])
    const t = trend(['node:n'], [0, 0, 0, 0, 0, 0, 4, 4])
    const f = followUps([report('2026-12-04', [t])], stats, historyWeeks, NOW)
    expect(f.cooled).toHaveLength(1)
    expect(f.cooled[0].since).toBe('2026-12-04')
    const again = followUps([report('2026-12-04', [t]), report('2026-12-11', [], f.cooled)], stats, historyWeeks, NOW)
    expect(again.cooled).toEqual([])
    expect(again.excluded.has('node:n')).toBe(true)
  })

  it('las tendencias de arranque en frío ("semana") no se siguen ni se excluyen', () => {
    const { stats, historyWeeks } = run(rising)
    const t = { ...trend(['node:n'], [0, 0, 0, 0, 0, 0, 1, 2]), kind: 'semana' } as Report['trends'][number]
    const f = followUps([report('2026-12-18', [t])], stats, historyWeeks, NOW)
    expect(f.continuing).toEqual([])
    expect(f.cooled).toEqual([])
    expect(f.excluded.has('node:n')).toBe(false)
  })

  it('el informe del mismo día no cuenta como anterior', () => {
    const { stats, historyWeeks } = run(rising)
    const f = followUps([report('2026-12-25', [trend(['node:n'], [0, 0, 0, 0, 0, 0, 1, 2])])], stats, historyWeeks, NOW)
    expect(f.continuing).toEqual([])
    expect(f.excluded.size).toBe(0)
  })

  it('pickCandidates devuelve como máximo 15, con muestras de las últimas 2 semanas', () => {
    const items = Array.from({ length: 20 }, (_, i) => ['ana', 'beto', 'carla'].map((s, j) => mk(s, 1 + j, [`t${i}`]))).flat()
    const { stats, historyWeeks } = run(items)
    const c = pickCandidates(stats, historyWeeks, items, new Set(), NOW)
    expect(c).toHaveLength(15)
    expect(c[0].samples).toHaveLength(3)
  })
})
