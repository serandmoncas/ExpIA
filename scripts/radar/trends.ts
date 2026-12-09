import type { TrendKind } from '@/lib/content/enums'
import type { FollowUp } from '@/lib/content/schema'
import type { Report } from '@/lib/content/types'
import type { ArchivedItem } from './archive'
import { MIN_HISTORY_WEEKS } from '@/lib/radar'
import { normalizeTerm } from './tag'

export const TREND_RULES = { minCreators: 3, growthFactor: 2, maxCandidates: 15, minHistoryWeeks: MIN_HISTORY_WEEKS, weeks: 8 } as const

/** `node:<id>` para nodos y `term:<normalizado>` para términos libres. */
export type Key = string

export interface KeyStats {
  key: Key
  /** 8 semanas: [0] la más vieja, [7] la que termina en `now`. */
  mentions: number[]
  creators1w: string[]
  creators2w: string[]
  creators4w: string[]
  firstSeen: string
}

export interface Candidate {
  key: Key
  kind: TrendKind
  stats: KeyStats
  samples: { title: string; url: string; source: string }[]
}

const WEEK_MS = 7 * 24 * 3600 * 1000
const MAX_SAMPLES = 8

function itemKeys(item: ArchivedItem): Key[] {
  const keys = new Set<Key>()
  for (const t of item.topics) keys.add(`node:${t}`)
  for (const t of item.terms) {
    const n = normalizeTerm(t)
    if (n) keys.add(`term:${n}`)
  }
  return [...keys]
}

/** Índice de semana (7 = termina en now) o null si cae fuera de las 8 semanas o en el futuro. */
export function weekIndex(publishedAt: string, now: Date): number | null {
  const age = now.getTime() - new Date(publishedAt).getTime()
  if (Number.isNaN(age) || age < 0) return null
  const back = age === 0 ? 0 : Math.ceil(age / WEEK_MS) - 1
  return back >= TREND_RULES.weeks ? null : TREND_RULES.weeks - 1 - back
}

const day = (s: string) => s.slice(0, 10)
const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)

export function buildStats(items: ArchivedItem[], personIds: Set<string>, now: Date): { stats: Map<Key, KeyStats>; historyWeeks: number } {
  const stats = new Map<Key, KeyStats>()
  const w = TREND_RULES.weeks
  let oldest = Infinity
  for (const item of items) {
    const at = new Date(item.publishedAt).getTime()
    if (!item.seeded && !Number.isNaN(at)) oldest = Math.min(oldest, at)
    const idx = item.seeded ? null : weekIndex(item.publishedAt, now)
    for (const key of itemKeys(item)) {
      let s = stats.get(key)
      if (!s) {
        s = { key, mentions: new Array(w).fill(0), creators1w: [], creators2w: [], creators4w: [], firstSeen: day(item.publishedAt) }
        stats.set(key, s)
      }
      if (day(item.publishedAt) < s.firstSeen) s.firstSeen = day(item.publishedAt)
      if (idx === null) continue
      s.mentions[idx]++
      if (!personIds.has(item.source)) continue
      const add = (list: string[]) => { if (!list.includes(item.source)) list.push(item.source) }
      if (idx >= w - 1) add(s.creators1w)
      if (idx >= w - 2) add(s.creators2w)
      if (idx >= w - 4) add(s.creators4w)
    }
  }
  const historyWeeks = Number.isFinite(oldest) ? Math.min(w, Math.max(0, Math.floor((now.getTime() - oldest) / WEEK_MS))) : 0
  return { stats, historyWeeks }
}

export function statsForKeys(stats: Map<Key, KeyStats>, keys: Key[]): KeyStats {
  const out: KeyStats = { key: keys.join('+'), mentions: new Array(TREND_RULES.weeks).fill(0), creators1w: [], creators2w: [], creators4w: [], firstSeen: '' }
  for (const k of keys) {
    const s = stats.get(k)
    if (!s) continue
    s.mentions.forEach((m, i) => (out.mentions[i] += m))
    for (const f of ['creators1w', 'creators2w', 'creators4w'] as const) out[f] = [...new Set([...out[f], ...s[f]])]
    if (!out.firstSeen || s.firstSeen < out.firstSeen) out.firstSeen = s.firstSeen
  }
  return out
}

/** `now` se añade a la firma del brief: "firstSeen en las últimas 2 semanas" no se puede decidir sin él. */
export function isCandidate(s: KeyStats, historyWeeks: number, now: Date): TrendKind | null {
  if (historyWeeks < TREND_RULES.minHistoryWeeks) return s.creators1w.length >= TREND_RULES.minCreators ? 'semana' : null
  if (s.creators2w.length < TREND_RULES.minCreators) return null
  const before = sum(s.mentions.slice(0, 6))
  const recent = s.mentions[6] + s.mentions[7]
  const twoWeeksAgo = day(new Date(now.getTime() - 2 * WEEK_MS).toISOString())
  if (before === 0 && s.firstSeen >= twoWeeksAgo) return 'nueva'
  if (recent / 2 >= TREND_RULES.growthFactor * baseline(s, historyWeeks)) return 'sube'
  return null
}

/** Promedio semanal de las 6 semanas previas, solo sobre las que tienen historial (tras el arranque en frío hay menos de 6). */
function baseline(s: KeyStats, historyWeeks: number): number {
  const base = Math.max(1, Math.min(6, historyWeeks - 2))
  return sum(s.mentions.slice(6 - base, 6)) / base
}

const growth = (s: KeyStats, historyWeeks: number) => ((s.mentions[6] + s.mentions[7]) / 2) / Math.max(baseline(s, historyWeeks), 0.5)

export function followUps(
  previous: Report[],
  stats: Map<Key, KeyStats>,
  historyWeeks: number,
  now: Date,
): { continuing: FollowUp[]; cooled: FollowUp[]; excluded: Set<Key> } {
  const since = day(new Date(now.getTime() - TREND_RULES.weeks * WEEK_MS).toISOString())
  const recent = previous.filter((r) => r.week >= since && r.week < day(now.toISOString())).sort((a, b) => (a.week < b.week ? -1 : 1))
  const alreadyCooled = new Set(recent.flatMap((r) => (r.cooled ?? []).flatMap((c) => c.keys)))
  // la aparición más vieja de cada conjunto de claves da `since` y la referencia de menciones
  const groups = new Map<string, { week: string; trend: Report['trends'][number] }>()
  // las de arranque en frío ('semana') no tienen línea base: ni se siguen ni se excluyen
  for (const r of recent) for (const t of r.trends ?? []) {
    if (t.kind === 'semana') continue
    const id = [...t.keys].sort().join('|')
    if (!groups.has(id)) groups.set(id, { week: r.week, trend: t })
  }
  const continuing: FollowUp[] = []
  const cooled: FollowUp[] = []
  const excluded = new Set<Key>()
  for (const { week, trend: t } of groups.values()) {
    t.keys.forEach((k) => excluded.add(k))
    const s = statsForKeys(stats, t.keys)
    const entry: FollowUp = { keys: t.keys, label: t.label, since: week, creators: s.creators2w.length, mentions: s.mentions }
    if (isCandidate(s, historyWeeks, now) !== null) continuing.push(entry)
    else if (s.mentions[6] + s.mentions[7] < (t.mentions[6] + t.mentions[7]) / 2 && !t.keys.some((k) => alreadyCooled.has(k))) cooled.push(entry)
  }
  return { continuing, cooled, excluded }
}

export function pickCandidates(stats: Map<Key, KeyStats>, historyWeeks: number, items: ArchivedItem[], excluded: Set<Key>, now: Date): Candidate[] {
  const picked: { key: Key; kind: TrendKind; stats: KeyStats }[] = []
  for (const [key, s] of stats) {
    if (excluded.has(key)) continue
    const kind = isCandidate(s, historyWeeks, now)
    if (kind) picked.push({ key, kind, stats: s })
  }
  picked.sort((a, b) => b.stats.creators2w.length - a.stats.creators2w.length || growth(b.stats, historyWeeks) - growth(a.stats, historyWeeks))
  const recent = items
    .filter((i) => !i.seeded && (weekIndex(i.publishedAt, now) ?? -1) >= TREND_RULES.weeks - 2)
    .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0))
  return picked.slice(0, TREND_RULES.maxCandidates).map((c) => {
    const samples: Candidate['samples'] = []
    const seen = new Set<string>()
    for (const i of recent) {
      if (samples.length >= MAX_SAMPLES) break
      if (seen.has(i.url) || !itemKeys(i).includes(c.key)) continue
      seen.add(i.url)
      samples.push({ title: i.title, url: i.url, source: i.source })
    }
    return { ...c, samples }
  })
}
