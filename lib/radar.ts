import { STATUSES, type Status } from '@/lib/content/enums'
import type { ReportItem } from '@/lib/content/schema'
import type { Report } from '@/lib/content/types'

export function getLatestReport(reports: Report[]): Report | undefined {
  return reports.reduce<Report | undefined>((best, r) => (!best || r.week > best.week ? r : best), undefined)
}

export function getTopItems(report: Report, limit = 3): ReportItem[] {
  return report.items.filter((i) => i.relevance === 'high').slice(0, limit)
}

export interface Mention {
  item: ReportItem
  week: string
}

export function getMentionsForTopic(reports: Report[], nodeId: string, limit = 3): Mention[] {
  return [...reports]
    .sort((a, b) => b.week.localeCompare(a.week))
    .flatMap((r) => r.items.filter((i) => i.topics.includes(nodeId)).map((item) => ({ item, week: r.week })))
    .slice(0, limit)
}

// El orden de STATUSES es el ciclo de vida: emerging → rising → mainstream → declining
export function isAdjacentStatus(from: Status, to: Status): boolean {
  return Math.abs(STATUSES.indexOf(from) - STATUSES.indexOf(to)) === 1
}

const weekFormat = new Intl.DateTimeFormat('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

export function formatWeek(week: string): string {
  return weekFormat.format(new Date(`${week}T00:00:00Z`))
}

export function sourceNames(sources: { id: string; name: string }[], people: { id: string; name: string }[]): Record<string, string> {
  return Object.fromEntries([...sources, ...people].map((s) => [s.id, s.name]))
}

const BARS = '▁▂▃▄▅▆▇█'

export function sparkline(mentions: number[]): string {
  const max = Math.max(0, ...mentions)
  return mentions.map((v) => BARS[max === 0 ? 0 : Math.round((v / max) * 7)]).join('')
}

export function getTrendingNodeIds(report: Report | undefined): Set<string> {
  const ids = new Set<string>()
  for (const t of report?.trends ?? []) {
    for (const k of t.keys) if (k.startsWith('node:')) ids.add(k.slice('node:'.length))
    if (t.learn.node) ids.add(t.learn.node)
  }
  return ids
}

// Semana en que va una tendencia: la de origen cuenta como la 1.ª (pasos de 7 días, redondeo hacia abajo).
export function weeksSince(week: string, since: string): number {
  const days = (Date.parse(`${week}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`)) / 86_400_000
  return Math.floor(days / 7) + 1
}
