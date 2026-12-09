import { loadCatalog } from '@/lib/content/load'
import { LABELS, TRABAJO_INFO } from '@/lib/content/enums'
import type { Proposal, RadarFrontmatter } from '@/lib/content/schema'
import type { Catalog } from '@/lib/content/types'
import { formatWeek } from '@/lib/radar'
import { collectItems, normalizeUrl, seenRadarUrls, seenUrls, type RawItem } from './collect'
import { buildRequests, fetchAll, type FetchFn } from './fetch-sources'
import { resolveMissingFeeds } from './resolve-feeds'
import { judge, EMPTY_JUDGEMENT, MODEL, type JudgeClient, type JudgeInput } from './judge'
import { validateJudgement, validateTrabajo } from './validate'
import { applyProposals, writeReport, type Proposals } from './apply'
import { readArchive, readFailures, type ArchivedItem } from './archive'
import { contarTrabajo, candidatosTrabajo, type ConteosTrabajo, type TrabajoCandidato } from './trabajo'
import { buildStats, followUps, pickCandidates, type Candidate, type Key, type KeyStats } from './trends'

export const MAX_ITEMS = 250
/** 8 y no 7: la foto diaria es a las 12:00 UTC y el semanal a las 13:00; seenUrls evita repetir ítems ya informados. */
export const WEEK_ITEMS_DAYS = 8
const DAY = 86_400_000
const toDay = (d: Date) => d.toISOString().slice(0, 10)

export interface RadarDeps {
  contentDir: string
  now: Date
  fetch: FetchFn
  client: JudgeClient
  githubToken?: string
  /** Carpeta con la rama datos/radar; sin ítems recientes ahí se leen los feeds en vivo */
  archiveDir?: string
  write: boolean
  log?: (msg: string) => void
}

export interface RadarResult {
  week: string
  hasChanges: boolean
  report?: RadarFrontmatter
  changed: string[]
  discarded: string[]
  failures: string[]
  prBody: string
}

export async function collectWeek(catalog: Catalog, deps: Pick<RadarDeps, 'now' | 'fetch' | 'githubToken'>) {
  const feeds = await resolveMissingFeeds(catalog.people, deps.fetch)
  // Los canales recién resueltos ya se leen esta misma semana
  const extra = Object.fromEntries(feeds.resolved.map((f) => [f.personId, f.channelId]))
  const fetched = await fetchAll(buildRequests(catalog.sources, catalog.people, deps.now, extra), deps.fetch, deps.githubToken)
  const items = collectItems(fetched.items, { now: deps.now, seen: seenUrls(catalog.reports), max: MAX_ITEMS })
  return {
    items,
    resolved: feeds.resolved,
    sourcesChecked: fetched.sourcesChecked,
    failures: [...feeds.failures, ...fetched.failures.map((f) => `${f.sourceId}: ${f.error} (${f.url})`)],
  }
}

const catalogPaths = (catalog: Catalog) => catalog.paths.map((p) => ({ id: p.id, title: p.title, nodes: p.steps.map((s) => s.node) }))

export function buildJudgeInput(catalog: Catalog, items: RawItem[], candidates: Candidate[] = [], trabajo?: JudgeInput['trabajo']): JudgeInput {
  return {
    items,
    nodes: catalog.nodes.map((n) => ({ id: n.id, title: n.title, status: n.status, level: n.level, summary: n.summary })),
    people: catalog.people.map((p) => ({ id: p.id, name: p.name, topics: p.topics, highlightCount: p.highlights.length })),
    categories: catalog.categories.map((c) => ({ id: c.id, label: c.label })),
    candidates: candidates.map((c) => ({ key: c.key, kind: c.kind, mentions: c.stats.mentions, creators: c.stats.creators2w.length, samples: c.samples })),
    paths: catalogPaths(catalog),
    ...(trabajo ? { trabajo } : {}),
  }
}

const inWindow = (item: ArchivedItem, now: Date, days: number) => {
  const t = Date.parse(item.publishedAt)
  return !item.seeded && t >= now.getTime() - days * DAY && t <= now.getTime() + DAY
}
const isTagged = (i: ArchivedItem) => i.topics.length > 0 || i.terms.length > 0

/** Ítems de la semana desde el archivo: sin sembrados ni URLs ya informadas; primero los etiquetados, luego los más recientes. */
export function weekFromArchive(archive: ArchivedItem[], catalog: Catalog, now: Date): RawItem[] {
  const seen = seenRadarUrls(catalog.reports)
  const byUrl = new Map<string, ArchivedItem>()
  for (const item of archive) {
    const url = normalizeUrl(item.url)
    if (!url || seen.has(url) || byUrl.has(url) || !inWindow(item, now, WEEK_ITEMS_DAYS)) continue
    byUrl.set(url, { ...item, url })
  }
  return [...byUrl.values()]
    .sort((a, b) => Number(isTagged(b)) - Number(isTagged(a)) || b.publishedAt.localeCompare(a.publishedAt))
    .slice(0, MAX_ITEMS)
    .map(({ title, url, source, publishedAt, excerpt }) => ({ title, url, source, publishedAt, excerpt }))
}

export function toReportProposals(p: Proposals): Proposal[] {
  return [
    ...p.statusChanges.map((c): Proposal => ({ type: 'status', target: c.nodeId, from: c.from, to: c.to, reason: c.reason, evidence: c.evidence })),
    ...p.newNodes.map((n): Proposal => ({ type: 'new-node', target: n.front.id, reason: n.reason, evidence: n.evidence })),
    ...p.highlights.map((h): Proposal => ({ type: 'highlight', target: h.personId, reason: h.reason, evidence: h.evidence })),
    ...p.feeds.map((f): Proposal => ({ type: 'feeds', target: f.personId, reason: 'ID del canal de YouTube resuelto automáticamente', evidence: [f.youtubeUrl] })),
  ]
}

export function renderPrBody({ report, summary, discarded, failures, pendientesTrabajo = 0 }: { report: RadarFrontmatter; summary: string; discarded: string[]; failures: string[]; pendientesTrabajo?: number }): string {
  const lines = [
    `## Radar IA: semana del ${formatWeek(report.week)}`, '',
    summary, '',
  ]
  if (report.trends.length) {
    lines.push('### Tendencias', '', ...report.trends.map((t) => `- **${t.label}** (${LABELS[t.kind].toLowerCase()}, en ${t.creators} creadores)`), '')
  }
  if (report.continuing.length) {
    lines.push('### Siguen subiendo', '', ...report.continuing.map((c) => `- **${c.label}** (desde ${formatWeek(c.since)}, en ${c.creators} creadores)`), '')
  }
  if (report.cooled.length) {
    lines.push('### Se enfriaron', '', ...report.cooled.map((c) => `- **${c.label}** (desde ${formatWeek(c.since)})`), '')
  }
  if (report.trabajo) {
    lines.push('### El trabajo con IA', '', report.trabajo.lectura, '', ...report.trabajo.items.map((i) => `- **${TRABAJO_INFO[i.subtema].label}**: [${i.title}](${i.url})`), '')
  }
  lines.push(
    `**Ítems:** ${report.items.length} · **Fuentes consultadas:** ${report.sourcesChecked}`, '',
  )
  if (pendientesTrabajo > 0) {
    lines.push(`**Pendientes de etiquetar para trabajo:** ${pendientesTrabajo} piezas de la semana (corre radar-backfill-trabajo si son muchas)`, '')
  }
  if (report.proposals.length) {
    lines.push('### Cambios aplicados', '')
    for (const p of report.proposals) {
      const step = p.type === 'status' ? ` (${p.from} → ${p.to})` : ''
      lines.push(`- **${LABELS[p.type]}** \`${p.target}\`${step}: ${p.reason}`)
    }
    lines.push('')
  }
  if (discarded.length) lines.push('### Propuestas descartadas por validación', '', ...discarded.map((d) => `- ${d}`), '')
  if (failures.length) lines.push('### Fuentes con error', '', ...failures.map((f) => `- ${f}`), '')
  lines.push('Revisa los cambios antes de mergear: los nodos nuevos llegan con `verified: false`.', '', 'Generado por el radar semanal de ExpIA.')
  return lines.join('\n')
}

// Los campos de tendencias vacíos no se escriben: los informes sin archivo quedan como antes
function compactReport(report: RadarFrontmatter): RadarFrontmatter {
  const { trends, continuing, cooled, trabajo, ...rest } = report
  return { ...rest, ...(trends.length ? { trends } : {}), ...(continuing.length ? { continuing } : {}), ...(cooled.length ? { cooled } : {}), ...(trabajo ? { trabajo } : {}) } as RadarFrontmatter
}

export async function runRadar(deps: RadarDeps): Promise<RadarResult> {
  const log = deps.log ?? (() => {})
  const catalog = loadCatalog(deps.contentDir)
  const week = toDay(deps.now)
  // Una corrida manual y el cron del mismo viernes darían la misma semana: la segunda reescribiría
  // el informe ya publicado (y sus propuestas new-node). Para rehacerlo, borra el MDX primero.
  if (catalog.reports.some((r) => r.week === week)) {
    log(`La semana ${week} ya tiene informe; no se vuelve a generar.`)
    return { week, hasChanges: false, changed: [], discarded: [], failures: [], prBody: '' }
  }
  const archive =deps.archiveDir ? readArchive(deps.archiveDir) : []
  const useArchive = archive.some((i) => inWindow(i, deps.now, 7))

  let items: RawItem[]
  let resolved: Proposals['feeds']
  let failures: string[]
  let sourcesChecked: number
  let candidates: Candidate[] = []
  let stats = new Map<Key, KeyStats>()
  let continuing: RadarFrontmatter['continuing'] = []
  let cooled: RadarFrontmatter['cooled'] = []
  let archiveUrls = new Set<string>()
  let history: number | undefined
  let trabajoInput: JudgeInput['trabajo']
  let pendientesTrabajo = 0
  if (useArchive) {
    // El archivo ya trae lo que leyó la recolección diaria: no se vuelven a pedir los feeds
    const feeds = await resolveMissingFeeds(catalog.people, deps.fetch)
    items = weekFromArchive(archive, catalog, deps.now)
    resolved = feeds.resolved
    // fallos de las recolecciones diarias de los últimos 7 días (incluido hoy)
    failures = [...new Set([...feeds.failures, ...readFailures(deps.archiveDir!, toDay(new Date(deps.now.getTime() - 6 * DAY)))])]
    sourcesChecked = new Set(items.map((i) => i.source)).size
    const personIds = new Set(catalog.people.map((p) => p.id))
    const built = buildStats(archive, personIds, deps.now)
    stats = built.stats
    history = built.historyWeeks
    const follow = followUps(catalog.reports, stats, built.historyWeeks, deps.now)
    continuing = follow.continuing
    cooled = follow.cooled
    candidates = pickCandidates(stats, built.historyWeeks, archive, follow.excluded, deps.now)
    archiveUrls = new Set(archive.filter((i) => inWindow(i, deps.now, 14)).map((i) => normalizeUrl(i.url) ?? i.url))
    const conteos = contarTrabajo(archive, deps.now)
    const candidatos = candidatosTrabajo(archive, seenRadarUrls(catalog.reports), deps.now)
    trabajoInput = { candidatos, conteos }
    const sinEtiquetar = new Set(archive.filter((i) => inWindow(i, deps.now, WEEK_ITEMS_DAYS) && i.trabajo === undefined).map((i) => normalizeUrl(i.url) ?? i.url))
    pendientesTrabajo = sinEtiquetar.size
    if (pendientesTrabajo > 0) log(`${pendientesTrabajo} piezas de la semana sin etiquetar para trabajo`)
    log(`${items.length} ítems del archivo de ${sourcesChecked} fuentes; ${candidates.length} candidatos a tendencia; ${candidatos.length} de trabajo`)
  } else {
    ;({ items, resolved, failures, sourcesChecked } = await collectWeek(catalog, deps))
    log(`${items.length} ítems nuevos de ${sourcesChecked} fuentes; ${failures.length} fallos`)
  }

  const called = items.length > 0 || candidates.length > 0 || (trabajoInput?.candidatos.length ?? 0) > 0
  const judgement = called ? await judge(deps.client, buildJudgeInput(catalog, items, candidates, trabajoInput)) : EMPTY_JUDGEMENT
  const validated = validateJudgement(judgement, {
    items,
    nodes: catalog.nodes,
    people: catalog.people,
    categoryIds: catalog.categories.map((c) => c.id),
    today: week,
    candidates,
    stats,
    archiveUrls,
    personIds: new Set(catalog.people.map((p) => p.id)),
    paths: catalogPaths(catalog),
  })
  const trabajo = trabajoInput
    ? validateTrabajo(judgement.trabajo, { candidatos: trabajoInput.candidatos, conteos: trabajoInput.conteos, itemUrls: new Set(validated.items.map((i) => i.url)) })
    : { section: null, discarded: [] as string[] }
  validated.discarded.push(...trabajo.discarded)
  const proposals: Proposals = { statusChanges: validated.statusChanges, newNodes: validated.newNodes, highlights: validated.highlights, feeds: resolved }
  const proposalCount = proposals.statusChanges.length + proposals.newNodes.length + proposals.highlights.length + proposals.feeds.length
  const trendCount = validated.trends.length + continuing.length + cooled.length
  if (validated.items.length === 0 && proposalCount === 0 && trendCount === 0 && !trabajo.section) {
    return { week, hasChanges: false, changed: [], discarded: validated.discarded, failures, prBody: '' }
  }

  const { changed, skipped, applied } = deps.write
    ? applyProposals(deps.contentDir, proposals)
    : { changed: [] as string[], skipped: [] as string[], applied: proposals }
  // learn.node puede apuntar a un nodo nuevo de esta semana: solo vale si de verdad se aplicó
  const knownNodes = new Set([...catalog.nodes.map((n) => n.id), ...applied.newNodes.map((n) => n.front.id)])
  const report: RadarFrontmatter = {
    week,
    from: toDay(new Date(deps.now.getTime() - 7 * DAY)),
    sourcesChecked,
    items: validated.items,
    proposals: toReportProposals(applied),
    trends: validated.trends.map((t) => (t.learn.node && !knownNodes.has(t.learn.node) ? { ...t, learn: { videos: t.learn.videos } } : t)),
    continuing,
    cooled,
    ...(history !== undefined ? { history } : {}),
    ...(trabajo.section && trabajoInput ? { trabajo: { ...trabajo.section, conteos: trabajoInput.conteos } } : {}),
    generated: { by: 'radar-agent', ...(called ? { model: MODEL } : {}), at: deps.now.toISOString() },
  }
  const summary = validated.summary || 'Sin novedades destacadas esta semana.'
  if (deps.write) changed.push(writeReport(deps.contentDir, compactReport(report), summary))
  const discarded = [...validated.discarded, ...skipped]
  return { week, hasChanges: true, report, changed, discarded, failures, prBody: renderPrBody({ report, summary, discarded, failures, pendientesTrabajo }) }
}
