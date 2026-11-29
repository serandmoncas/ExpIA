import fs from 'node:fs'
import path from 'node:path'
import { loadCatalog } from '@/lib/content/load'
import { readArchive, type ArchivedItem } from './archive'
import { normalizeUrl, seenUrls, type RawItem } from './collect'

export interface EvalSample { createdAt: string; seed: number; source: string; items: RawItem[] }

// PRNG con semilla: la misma semilla reproduce la misma muestra
function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Ítems de la recolección diaria que el juez aún no informó, sin sembrados, barajados con semilla. */
export function pickSample(archive: ArchivedItem[], seen: Set<string>, opts: { size: number; seed: number }): RawItem[] {
  const byUrl = new Map<string, RawItem>()
  for (const i of archive) {
    const key = normalizeUrl(i.url) ?? i.url
    if (i.seeded || seen.has(key) || byUrl.has(key)) continue
    byUrl.set(key, { title: i.title, url: i.url, source: i.source, publishedAt: i.publishedAt, excerpt: i.excerpt })
  }
  // orden estable antes de barajar: el orden de lectura del archivo no debe cambiar la muestra
  const pool = [...byUrl.values()].sort((a, b) => a.url.localeCompare(b.url))
  const rand = mulberry32(opts.seed)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool.slice(0, opts.size)
}

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(name)
  return i >= 0 ? args[i + 1] : undefined
}

function main() {
  const args = process.argv.slice(2)
  const archiveDir = arg(args, '--archive')
  if (!archiveDir) {
    console.error('Uso: npm run radar:sample -- --archive <carpeta de datos/radar> [--size 30] [--seed 20261129]')
    process.exit(1)
  }
  const size = Number(arg(args, '--size') ?? 30)
  const seed = Number(arg(args, '--seed') ?? 20261129)
  const catalog = loadCatalog(path.join(process.cwd(), 'content'))
  const items = pickSample(readArchive(path.resolve(archiveDir)), seenUrls(catalog.reports), { size, seed })
  const sample: EvalSample = { createdAt: new Date().toISOString(), seed, source: 'datos/radar', items }
  const out = path.join('evals', 'radar', 'sample.json')
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, JSON.stringify(sample, null, 2) + '\n')
  console.log(`${items.length} ítems en ${out}`)
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) main()
