import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { runDaily, taggingFailed } from '@/scripts/radar/daily'
import { readArchive, readArchiveByDay, readFailures, writeDay, type ArchivedItem } from '@/scripts/radar/archive'
import type { FetchFn } from '@/scripts/radar/fetch-sources'
import type { JudgeClient } from '@/scripts/radar/judge'
import { BASE_FILES, makeDir } from './helpers/radar-content'

const fixture = (name: string) => fs.readFileSync(path.join(process.cwd(), 'tests/fixtures/radar', name), 'utf8')
const NOW = new Date('2026-10-22T12:00:00Z')

function rss(items: { link: string; at: Date }[]): string {
  const body = items.map((i) => `<item><title>t ${i.link}</title><link>${i.link}</link><pubDate>${i.at.toUTCString()}</pubDate><description>d</description></item>`).join('')
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>b</title>${body}</channel></rss>`
}
function fakeFetch(blog: string): FetchFn {
  const routes: Record<string, string> = {
    'https://www.youtube.com/@p': fixture('channel.html'),
    'https://www.youtube.com/feeds/videos.xml': fixture('atom.xml'),
    'https://blog.example.com/feed.xml': blog,
  }
  return (async (input: RequestInfo | URL) => {
    const url = String(input)
    const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix))
    return hit ? new Response(hit[1]) : new Response('no encontrado', { status: 404 })
  }) as FetchFn
}
// Etiqueta todo lo que recibe con el tema 'mcp'
function taggingClient(fail = false) {
  return {
    beta: {
      messages: {
        parse: async (p: { messages: { content: string }[] }) => {
          if (fail) throw new Error('sin llave')
          const sent = JSON.parse(p.messages[0].content.split('\n\n').pop()!) as { url: string }[]
          return { stop_reason: 'end_turn', parsed_output: { items: sent.map((i) => ({ url: i.url, topics: ['mcp'], terms: ['agentes'], eje: 'herramientas', trabajo: [] })) } }
        },
      },
    },
  } as unknown as JudgeClient
}
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3_600_000)
const archiveDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'expia-archive-'))
const old = (url: string, over: Partial<ArchivedItem> = {}): ArchivedItem => ({
  title: 'viejo', url, source: 'blog', publishedAt: hoursAgo(72).toISOString(), excerpt: '', topics: [], terms: [], eje: null, taggedAt: null, ...over,
})

describe('runDaily', () => {
  it('guarda los ítems nuevos etiquetados en items/<día>.json', async () => {
    const dir = archiveDir()
    const res = await runDaily({ contentDir: makeDir(BASE_FILES), archiveDir: dir, now: NOW, fetch: fakeFetch(rss([])), client: taggingClient() })
    expect(res.day).toBe('2026-10-22')
    expect(res.added).toBe(1)
    expect(res.tagged).toBe(1)
    expect(res.untagged).toBe(0)
    const day = readArchiveByDay(dir).get('2026-10-22')!
    expect(day).toHaveLength(1)
    expect(day[0].topics).toEqual(['mcp'])
    expect(day[0].taggedAt).toBe(NOW.toISOString())
    expect(fs.existsSync(path.join(dir, 'items', '2026-10-22.json'))).toBe(true)
  })

  it('no vuelve a guardar un ítem que ya está en el archivo', async () => {
    const dir = archiveDir()
    const deps = { contentDir: makeDir(BASE_FILES), archiveDir: dir, now: NOW, fetch: fakeFetch(rss([])), client: taggingClient() }
    await runDaily(deps)
    const second = await runDaily(deps)
    expect(second.added).toBe(0)
    expect(readArchive(dir).filter((i) => !i.seeded)).toHaveLength(1)
  })

  it('recupera un ítem de anteayer', async () => {
    const dir = archiveDir()
    const blog = rss([{ link: 'https://blog.example.com/anteayer', at: hoursAgo(36) }])
    const res = await runDaily({ contentDir: makeDir(BASE_FILES), archiveDir: dir, now: NOW, fetch: fakeFetch(blog), client: taggingClient() })
    expect(res.added).toBe(2)
    expect(readArchive(dir).map((i) => i.url)).toContain('https://blog.example.com/anteayer')
  })

  it('reetiqueta ítems pendientes de días anteriores en su archivo original', async () => {
    const dir = archiveDir()
    writeDay(dir, '2026-10-19', [old('https://blog.example.com/pendiente'), old('https://blog.example.com/listo', { taggedAt: '2026-10-19T10:00:00.000Z', topics: ['rag'], trabajo: [] })])
    const res = await runDaily({ contentDir: makeDir(BASE_FILES), archiveDir: dir, now: NOW, fetch: fakeFetch(rss([])), client: taggingClient() })
    expect(res.retagged).toBe(1)
    const days = readArchiveByDay(dir)
    const d19 = days.get('2026-10-19')!
    expect(d19.find((i) => i.url.endsWith('/pendiente'))!.taggedAt).toBe(NOW.toISOString())
    expect(d19.find((i) => i.url.endsWith('/listo'))!.topics).toEqual(['rag'])
    expect(days.get('2026-10-22')!.some((i) => i.url.endsWith('/pendiente'))).toBe(false)
  })

  it('reetiqueta piezas de los últimos 14 días a las que les falta trabajo', async () => {
    const dir = archiveDir()
    const sent: string[] = []
    const client = {
      beta: { messages: { parse: async (p: { messages: { content: string }[] }) => {
        const items = JSON.parse(p.messages[0].content.split('\n\n').pop()!) as { url: string }[]
        sent.push(...items.map((i) => i.url))
        return { stop_reason: 'end_turn', parsed_output: { items: items.map((i) => ({ url: i.url, topics: ['mcp'], terms: [], eje: null, trabajo: ['delegacion'] })) } }
      } } },
    } as unknown as JudgeClient
    const tagged = { taggedAt: '2026-10-01T10:00:00.000Z', topics: ['rag'], terms: ['x'] }
    writeDay(dir, '2026-10-19', [old('https://blog.example.com/reciente', tagged)])
    writeDay(dir, '2026-10-02', [old('https://blog.example.com/lejano', { ...tagged, publishedAt: hoursAgo(20 * 24).toISOString() })])
    const res = await runDaily({ contentDir: makeDir(BASE_FILES), archiveDir: dir, now: NOW, fetch: fakeFetch(rss([])), client })
    expect(res.retagged).toBe(1)
    expect(sent).toContain('https://blog.example.com/reciente')
    expect(sent).not.toContain('https://blog.example.com/lejano')
    const days = readArchiveByDay(dir)
    const it = days.get('2026-10-19')!.find((i) => i.url.endsWith('/reciente'))!
    expect(it.trabajo).toEqual(['delegacion'])
    expect(it.topics).toEqual(['rag'])
    expect(it.taggedAt).toBe(tagged.taggedAt)
    expect(days.get('2026-10-02')![0].trabajo).toBeUndefined()
  })

  it('no reetiqueta ítems de más de 14 días ni los sembrados', async () => {
    const dir = archiveDir()
    writeDay(dir, '2026-09-01', [old('https://blog.example.com/antiguo', { publishedAt: '2026-09-01T00:00:00.000Z' })])
    const files = { ...BASE_FILES }
    const res = await runDaily({ contentDir: makeDir(files), archiveDir: dir, now: NOW, fetch: fakeFetch(rss([])), client: taggingClient() })
    expect(res.retagged).toBe(0)
  })

  it('deja los ítems sin etiquetar y lo informa si la API falla', async () => {
    const dir = archiveDir()
    const logs: string[] = []
    const res = await runDaily({ contentDir: makeDir(BASE_FILES), archiveDir: dir, now: NOW, fetch: fakeFetch(rss([])), client: taggingClient(true), log: (m) => logs.push(m) })
    expect(res.added).toBe(1)
    expect(res.tagged).toBe(0)
    expect(res.untagged).toBe(1)
    expect(logs.some((l) => /sin etiquetar/i.test(l) && l.includes('1'))).toBe(true)
    expect(readArchive(dir)[0].taggedAt).toBeNull()
    expect(taggingFailed(res)).toBe(true)
  })

  it('taggingFailed solo es verdadero si había ítems y ninguno quedó etiquetado', () => {
    const r = { day: 'd', added: 0, failures: [] }
    expect(taggingFailed({ ...r, tagged: 0, retagged: 0, untagged: 0 })).toBe(false)
    expect(taggingFailed({ ...r, tagged: 1, retagged: 0, untagged: 3 })).toBe(false)
    expect(taggingFailed({ ...r, tagged: 0, retagged: 1, untagged: 3 })).toBe(false)
    expect(taggingFailed({ ...r, tagged: 0, retagged: 0, untagged: 2 })).toBe(true)
  })

  it('guarda los fallos de las fuentes en failures/<día>.json', async () => {
    const dir = archiveDir()
    const broken = (async (input: RequestInfo | URL) => (String(input).startsWith('https://blog.example.com') ? new Response('caído', { status: 500 }) : fakeFetch(rss([]))(input))) as FetchFn
    const res = await runDaily({ contentDir: makeDir(BASE_FILES), archiveDir: dir, now: NOW, fetch: broken, client: taggingClient() })
    expect(res.failures.length).toBeGreaterThan(0)
    expect(fs.existsSync(path.join(dir, 'failures', '2026-10-22.json'))).toBe(true)
    expect(readFailures(dir, '2026-10-22')).toEqual(res.failures)
  })

  it('siembra desde los informes en la primera ejecución', async () => {
    const dir = archiveDir()
    const report = `---
week: "2026-10-16"
from: "2026-10-09"
sourcesChecked: 1
items:
  - { title: "Informe viejo", url: "https://blog.example.com/del-informe", source: "blog", publishedAt: "2026-10-10", summary: "Algo.", topics: ["mcp"], relevance: high }
proposals: []
generated: { by: radar-agent, at: "2026-10-16T13:00:00.000Z" }
---

## Resumen de la semana

Resumen.
`
    const contentDir = makeDir({ ...BASE_FILES, 'radar/2026-10-16.mdx': report })
    await runDaily({ contentDir, archiveDir: dir, now: NOW, fetch: fakeFetch(rss([])), client: taggingClient() })
    expect(fs.existsSync(path.join(dir, 'items', 'seed.json'))).toBe(true)
    expect(readArchiveByDay(dir).get('seed')!.map((i) => i.url)).toEqual(['https://blog.example.com/del-informe'])
  })
})
