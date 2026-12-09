import { TRABAJO_SUBTEMAS, type TrabajoSubtema } from '@/lib/content/enums'
import type { ArchivedItem } from './archive'
import { normalizeUrl } from './collect'
import { TREND_RULES, weekIndex } from './trends'

// Debe coincidir con WEEK_ITEMS_DAYS de pipeline.ts (no se importa: pipeline importará este módulo).
const WEEK_ITEMS_DAYS = 8
const DAY = 86_400_000
const WEEK_MS = 7 * DAY
export const MAX_CANDIDATOS_TRABAJO = 50

export interface ConteosTrabajo {
  subtemas: Record<TrabajoSubtema, { piezas: number[]; fuentes: number[] }>
  /** Todas las piezas no sembradas de cada semana, traten o no de trabajo */
  total: number[]
  /** Semanas de historial real (misma regla que historyWeeks de buildStats) */
  history: number
}

export function contarTrabajo(archive: ArchivedItem[], now: Date): ConteosTrabajo {
  const w = TREND_RULES.weeks
  const zeros = () => new Array<number>(w).fill(0)
  const subtemas = Object.fromEntries(TRABAJO_SUBTEMAS.map((s) => [s, { piezas: zeros(), fuentes: zeros() }])) as ConteosTrabajo['subtemas']
  const total = zeros()
  const sources = Object.fromEntries(TRABAJO_SUBTEMAS.map((s) => [s, Array.from({ length: w }, () => new Set<string>())])) as Record<TrabajoSubtema, Set<string>[]>
  let oldest = Infinity
  for (const item of archive) {
    if (item.seeded) continue
    const at = new Date(item.publishedAt).getTime()
    if (!Number.isNaN(at)) oldest = Math.min(oldest, at)
    const idx = weekIndex(item.publishedAt, now)
    if (idx === null) continue
    total[idx]++
    for (const s of new Set(item.trabajo ?? [])) {
      subtemas[s].piezas[idx]++
      sources[s][idx].add(item.source)
    }
  }
  for (const s of TRABAJO_SUBTEMAS) sources[s].forEach((set, i) => (subtemas[s].fuentes[i] = set.size))
  const history = Number.isFinite(oldest) ? Math.min(w, Math.max(0, Math.floor((now.getTime() - oldest) / WEEK_MS))) : 0
  return { subtemas, total, history }
}

export interface TrabajoCandidato {
  title: string
  url: string
  source: string
  publishedAt: string
  excerpt?: string
  subtemas: TrabajoSubtema[]
}

export function candidatosTrabajo(archive: ArchivedItem[], seen: Set<string>, now: Date, max = MAX_CANDIDATOS_TRABAJO): TrabajoCandidato[] {
  const byUrl = new Map<string, TrabajoCandidato>()
  for (const item of archive) {
    const url = normalizeUrl(item.url)
    const t = Date.parse(item.publishedAt)
    const inWindow = t >= now.getTime() - WEEK_ITEMS_DAYS * DAY && t <= now.getTime() + DAY
    if (!url || item.seeded || !item.trabajo?.length || seen.has(url) || byUrl.has(url) || !inWindow) continue
    byUrl.set(url, { title: item.title, url, source: item.source, publishedAt: item.publishedAt, excerpt: item.excerpt, subtemas: item.trabajo })
  }
  const bySource = new Map<string, TrabajoCandidato[]>()
  for (const c of byUrl.values()) bySource.set(c.source, [...(bySource.get(c.source) ?? []), c])
  // fuentes con la pieza más nueva primero: el tope de max favorece lo reciente
  const queues = [...bySource.values()]
    .map((q) => q.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)))
    .sort((a, b) => b[0].publishedAt.localeCompare(a[0].publishedAt))
  const out: TrabajoCandidato[] = []
  for (let round = 0; out.length < max; round++) {
    let any = false
    for (const q of queues) {
      if (round < q.length && out.length < max) { out.push(q[round]); any = true }
    }
    if (!any) break
  }
  return out
}
