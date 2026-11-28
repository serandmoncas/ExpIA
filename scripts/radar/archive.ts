import fs from 'node:fs'
import path from 'node:path'
import type { Eje } from '@/lib/content/enums'
import type { Report } from '@/lib/content/types'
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

const key = (url: string) => normalizeUrl(url) ?? url
const itemsDir = (dir: string) => path.join(dir, 'items')

function writeJson(file: string, data: DayFile): void {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
}

const byDateDesc = (a: ArchivedItem, b: ArchivedItem) => (a.publishedAt < b.publishedAt ? 1 : a.publishedAt > b.publishedAt ? -1 : 0)

export function readArchive(dir: string): ArchivedItem[] {
  const base = itemsDir(dir)
  if (!fs.existsSync(base)) return []
  return fs
    .readdirSync(base)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .flatMap((f) => (JSON.parse(fs.readFileSync(path.join(base, f), 'utf8')) as DayFile).items)
}

export function writeDay(dir: string, day: string, items: ArchivedItem[]): string {
  const file = path.join(itemsDir(dir), `${day}.json`)
  const existing = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as DayFile).items : []
  const seen = new Set<string>()
  const merged: ArchivedItem[] = []
  for (const it of [...existing, ...items]) {
    const k = key(it.url)
    if (seen.has(k)) continue
    seen.add(k)
    merged.push(it)
  }
  writeJson(file, { day, items: merged.sort(byDateDesc) })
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
