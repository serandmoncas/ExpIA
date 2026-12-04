import fs from 'node:fs'
import path from 'node:path'
import type { Eje } from '@/lib/content/enums'
import type { Report } from '@/lib/content/types'
import type { Judgement, JudgeInput } from './judge'
import { normalizeUrl, type RawItem } from './collect'

export interface ArchivedItem extends RawItem {
  topics: string[]
  terms: string[]
  eje: Eje | null
  taggedAt: string | null
  seeded?: true
}

interface DayFile {
  day: string
  items: ArchivedItem[]
}

interface FailuresFile {
  day: string
  failures: string[]
}

const key = (url: string) => normalizeUrl(url) ?? url
const itemsDir = (dir: string) => path.join(dir, 'items')

const failuresDir = (dir: string) => path.join(dir, 'failures')

function writeJson(file: string, data: DayFile | FailuresFile): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}

const byDateDesc = (a: ArchivedItem, b: ArchivedItem) => (a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0)

export function readArchiveByDay(dir: string): Map<string, ArchivedItem[]> {
  const base = itemsDir(dir)
  const out = new Map<string, ArchivedItem[]>()
  if (!fs.existsSync(base)) return out
  for (const f of fs.readdirSync(base).filter((f) => f.endsWith('.json')).sort()) {
    const data = JSON.parse(fs.readFileSync(path.join(base, f), 'utf8')) as DayFile
    out.set(data.day, [...(out.get(data.day) ?? []), ...data.items])
  }
  return out
}

export function readArchive(dir: string): ArchivedItem[] {
  return [...readArchiveByDay(dir).values()].flat()
}

export function writeDay(dir: string, day: string, items: ArchivedItem[]): string {
  const file = path.join(itemsDir(dir), `${day}.json`)
  const existing = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as DayFile).items : []
  // el ítem entrante reemplaza al existente con la misma URL normalizada (permite re-etiquetar)
  const merged = new Map<string, ArchivedItem>()
  for (const it of [...existing, ...items]) merged.set(key(it.url), it)
  writeJson(file, { day, items: [...merged.values()].sort(byDateDesc) })
  return file
}

export function archivedUrls(items: ArchivedItem[]): Set<string> {
  return new Set(items.map((i) => key(i.url)))
}

export function seedFromReports(dir: string, reports: Report[]): number {
  const file = path.join(itemsDir(dir), 'seed.json')
  if (fs.existsSync(file)) return 0
  const seen = new Set<string>()
  const items: ArchivedItem[] = []
  for (const r of reports) {
    for (const i of r.items) {
      const k = key(i.url)
      if (seen.has(k)) continue
      seen.add(k)
      items.push({
        title: i.title,
        url: i.url,
        source: i.source,
        publishedAt: i.publishedAt,
        excerpt: i.summary,
        topics: i.topics,
        terms: [],
        eje: null,
        taggedAt: r.generated.at,
        seeded: true,
      })
    }
  }
  writeJson(file, { day: 'seed', items: items.sort(byDateDesc) })
  return items.length
}

/** Fallos de fuentes de la recolección diaria; reescribe el del mismo día con lo último. */
export function writeFailures(dir: string, day: string, failures: string[]): string {
  const file = path.join(failuresDir(dir), `${day}.json`)
  writeJson(file, { day, failures })
  return file
}

/** Fallos desde `sinceDay` (incluido), sin duplicados y en orden de aparición. */
export function readFailures(dir: string, sinceDay: string): string[] {
  const base = failuresDir(dir)
  if (!fs.existsSync(base)) return []
  const out = new Set<string>()
  for (const f of fs.readdirSync(base).filter((f) => f.endsWith('.json')).sort()) {
    const data = JSON.parse(fs.readFileSync(path.join(base, f), 'utf8')) as FailuresFile
    if (data.day >= sinceDay) data.failures.forEach((x) => out.add(x))
  }
  return [...out]
}

export interface JudgeRunFile { week: string; model: string; at: string; input: JudgeInput; output: Judgement }

/** Guarda la entrada y la salida cruda del juez de una semana: base para volver a juzgar y crecer el golden set. */
export function writeJudgeRun(dir: string, week: string, run: Omit<JudgeRunFile, 'week'>): string {
  const file = path.join(dir, 'judge-runs', `${week}.json`)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const data: JudgeRunFile = { week, ...run }
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
  return file
}
