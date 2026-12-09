import { loadCatalog } from '@/lib/content/load'
import { collectItems } from './collect'
import { buildRequests, fetchAll, type FetchFn } from './fetch-sources'
import { resolveMissingFeeds } from './resolve-feeds'
import type { JudgeClient } from './judge'
import { archivedUrls, readArchive, readArchiveByDay, seedFromReports, writeDay, writeFailures, type ArchivedItem } from './archive'
import { needsTagging, tagItems } from './tag'

export const DAILY_WINDOW_DAYS = 2
export const RETAG_WINDOW_DAYS = 14
const DAY = 86_400_000

export interface DailyDeps {
  contentDir: string
  archiveDir: string
  now: Date
  fetch: FetchFn
  client: JudgeClient
  githubToken?: string
  log?: (m: string) => void
}

export interface DailyResult {
  day: string
  added: number
  tagged: number
  retagged: number
  untagged: number
  failures: string[]
}

/** Había ítems que etiquetar y ninguno quedó etiquetado: casi seguro un problema con la API o la llave. */
export function taggingFailed(r: DailyResult): boolean {
  return r.untagged > 0 && r.tagged + r.retagged === 0
}

export async function runDaily(deps: DailyDeps): Promise<DailyResult> {
  const log = deps.log ?? (() => {})
  const { archiveDir, now } = deps
  const day = now.toISOString().slice(0, 10)
  const catalog = loadCatalog(deps.contentDir)

  const seeded = seedFromReports(archiveDir, catalog.reports)
  if (seeded) log(`Archivo sembrado con ${seeded} ítems de informes anteriores`)

  const feeds = await resolveMissingFeeds(catalog.people, deps.fetch)
  const extra = Object.fromEntries(feeds.resolved.map((f) => [f.personId, f.channelId]))
  const fetched = await fetchAll(buildRequests(catalog.sources, catalog.people, now, extra), deps.fetch, deps.githubToken)
  const failures = [...feeds.failures, ...fetched.failures.map((f) => `${f.sourceId}: ${f.error} (${f.url})`)]
  // el semanal no vuelve a leer los feeds: los fallos le llegan por el archivo
  writeFailures(archiveDir, day, failures)

  const fresh: ArchivedItem[] = collectItems(fetched.items, {
    now,
    seen: archivedUrls(readArchive(archiveDir)),
    max: Infinity,
    days: DAILY_WINDOW_DAYS,
  }).map((i) => ({ ...i, topics: [], terms: [], eje: null, taggedAt: null }))

  // Pendientes de etiquetar (o sin trabajo) de los últimos 14 días, con el día de su archivo original
  const since = now.getTime() - RETAG_WINDOW_DAYS * DAY
  const pending: { item: ArchivedItem; day: string }[] = []
  for (const [d, items] of readArchiveByDay(archiveDir)) {
    if (d === 'seed') continue
    for (const item of items) {
      if (!item.seeded && needsTagging(item) && Date.parse(item.publishedAt) >= since) pending.push({ item, day: d })
    }
  }

  const nodeIds = catalog.nodes.map((n) => n.id)
  const result = await tagItems(deps.client, [...fresh, ...pending.map((p) => p.item)], nodeIds, now)
  const taggedFresh = result.slice(0, fresh.length)
  const taggedPending = result.slice(fresh.length)

  if (taggedFresh.length) writeDay(archiveDir, day, taggedFresh)
  const byDay = new Map<string, ArchivedItem[]>()
  taggedPending.forEach((item, i) => {
    if (needsTagging(item)) return // sin cambios: no se reescribe
    byDay.set(pending[i].day, [...(byDay.get(pending[i].day) ?? []), item])
  })
  for (const [d, items] of byDay) writeDay(archiveDir, d, items)

  const tagged = taggedFresh.filter((i) => !needsTagging(i)).length
  const retagged = taggedPending.filter((i) => !needsTagging(i)).length
  const untagged = result.length - tagged - retagged
  log(`${fresh.length} ítems nuevos (${tagged} etiquetados), ${retagged} reetiquetados, ${fetched.sourcesChecked} fuentes; ${failures.length} fallos`)
  log(`${untagged} ítems sin etiquetar`)
  return { day, added: fresh.length, tagged, retagged, untagged, failures }
}
