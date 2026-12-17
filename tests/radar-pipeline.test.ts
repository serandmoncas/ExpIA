import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { runRadar, renderPrBody, weekFromArchive } from '@/scripts/radar/pipeline'
import { renderReport } from '@/scripts/radar/apply'
import { writeFailures, type ArchivedItem } from '@/scripts/radar/archive'
import type { RadarFrontmatter } from '@/lib/content/schema'
import type { FetchFn } from '@/scripts/radar/fetch-sources'
import type { Judgement, JudgeClient } from '@/scripts/radar/judge'
import { loadCatalog } from '@/lib/content/load'
import { TRABAJO_INFO } from '@/lib/content/enums'
import { BASE_FILES, PERSON, makeDir } from './helpers/radar-content'

const fixture = (name: string) => fs.readFileSync(path.join(process.cwd(), 'tests/fixtures/radar', name), 'utf8')
const NOW = new Date('2026-10-23T13:00:00Z')

function fakeFetch(routes: Record<string, string>): FetchFn {
  return (async (input: RequestInfo | URL) => {
    const url = String(input)
    const hit = Object.entries(routes).find(([prefix]) => url.startsWith(prefix))
    return hit ? new Response(hit[1]) : new Response('no encontrado', { status: 404 })
  }) as FetchFn
}
const ROUTES = {
  'https://www.youtube.com/@p': fixture('channel.html'),
  'https://www.youtube.com/feeds/videos.xml': fixture('atom.xml'),
  'https://blog.example.com/feed.xml': fixture('rss.xml'),
}

const JUDGEMENT: Judgement = {
  summary: 'Semana de agentes.',
  items: [
    { url: 'https://blog.example.com/nuevo-modelo', topics: ['mcp'], relevance: 'high', summary: 'Un modelo nuevo para agentes.' },
    { url: 'https://inventado.example.com/x', topics: ['mcp'], relevance: 'medium', summary: 'No existe.' },
  ],
  statusChanges: [{ nodeId: 'mcp', to: 'rising', reason: 'Más adopción', evidence: ['https://blog.example.com/nuevo-modelo'] }],
  newNodes: [],
  highlights: [{ personId: 'p', url: 'https://www.youtube.com/watch?v=abc123', format: 'video', topic: 'mcp', reason: 'Buen video' }],
  trends: [],
  trabajo: null,
}

function fakeClient(result: Judgement) {
  const calls: { messages: { content: string }[] }[] = []
  const client = {
    beta: { messages: { parse: async (params: { messages: { content: string }[] }) => { calls.push(params); return { stop_reason: 'end_turn', parsed_output: result } } } },
  } as unknown as JudgeClient
  return { client, calls }
}

describe('runRadar', () => {
  it('recolecta, juzga, valida, aplica y escribe un informe válido', async () => {
    const dir = makeDir(BASE_FILES)
    const { client, calls } = fakeClient(JUDGEMENT)
    const res = await runRadar({ contentDir: dir, now: NOW, fetch: fakeFetch(ROUTES), client, write: true })

    expect(calls).toHaveLength(1)
    expect(calls[0].messages[0].content).toContain('https://www.youtube.com/watch?v=abc123')
    expect(res.hasChanges).toBe(true)
    expect(res.week).toBe('2026-10-23')
    expect(res.report!.items.map((i) => i.url)).toEqual(['https://blog.example.com/nuevo-modelo'])
    expect(res.report!.proposals.map((p) => p.type)).toEqual(['status', 'highlight', 'feeds'])
    expect(res.report!.sourcesChecked).toBe(2)
    expect(res.discarded.some((d) => d.includes('inventado.example.com'))).toBe(true)
    expect(res.prBody).toContain('Cambios aplicados')
    expect(res.prBody).toContain('Propuestas descartadas por validación')

    const cat = loadCatalog(dir)
    expect(cat.byId.get('mcp')!.status).toBe('rising')
    expect(cat.peopleById.get('p')!.highlights).toHaveLength(2)
    expect(cat.peopleById.get('p')!.feeds?.youtubeChannelId).toBe('UCabcdefghijklmnopqrstuv')
    expect(cat.reports[0]).toMatchObject({ week: '2026-10-23', summary: 'Semana de agentes.' })
  })

  it('con write: false no toca los archivos', async () => {
    const dir = makeDir(BASE_FILES)
    const res = await runRadar({ contentDir: dir, now: NOW, fetch: fakeFetch(ROUTES), client: fakeClient(JUDGEMENT).client, write: false })
    expect(res.hasChanges).toBe(true)
    expect(res.changed).toEqual([])
    expect(loadCatalog(dir).byId.get('mcp')!.status).toBe('emerging')
    expect(fs.existsSync(path.join(dir, 'radar'))).toBe(false)
  })

  it('sin archivo, runRadar lee los feeds en vivo y el informe no trae tendencias', async () => {
    const dir = makeDir(BASE_FILES)
    const urls: string[] = []
    const base = fakeFetch(ROUTES)
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => { urls.push(String(input)); return base(input, init) }) as FetchFn
    const res = await runRadar({ contentDir: dir, archiveDir: path.join(dir, 'no-existe'), now: NOW, fetch, client: fakeClient(JUDGEMENT).client, write: true })
    expect(urls.some((u) => u.startsWith('https://blog.example.com/feed.xml'))).toBe(true)
    expect(res.report!.trends).toEqual([])
    expect(res.report!.continuing).toEqual([])
    expect(res.report!.cooled).toEqual([])
    const mdx = fs.readFileSync(path.join(dir, 'radar/2026-10-23.mdx'), 'utf8')
    expect(mdx).not.toMatch(/^(trends|continuing|cooled|history):/m)
  })

  it('sin ítems nuevos ni feeds no llama al modelo ni reporta cambios', async () => {
    const noYoutube = PERSON.replace('  youtube: https://www.youtube.com/@p', '  x: https://x.com/p')
    const dir = makeDir({ ...BASE_FILES, 'people/p.mdx': noYoutube })
    const { client, calls } = fakeClient(JUDGEMENT)
    const res = await runRadar({ contentDir: dir, now: new Date('2026-12-01T13:00:00Z'), fetch: fakeFetch(ROUTES), client, write: true })
    expect(calls).toHaveLength(0)
    expect(res.hasChanges).toBe(false)
    expect(res.changed).toEqual([])
  })

  it('si la semana ya tiene informe, no llama al modelo ni lo reescribe (corrida manual + cron del mismo viernes)', async () => {
    const dir = makeDir(BASE_FILES)
    await runRadar({ contentDir: dir, now: NOW, fetch: fakeFetch(ROUTES), client: fakeClient(JUDGEMENT).client, write: true })
    const report = path.join(dir, 'radar/2026-10-23.mdx')
    const before = fs.readFileSync(report, 'utf8')

    const { client, calls } = fakeClient(JUDGEMENT)
    const res = await runRadar({ contentDir: dir, now: new Date('2026-10-23T21:00:00Z'), fetch: fakeFetch(ROUTES), client, write: true })
    expect(calls).toHaveLength(0)
    expect(res.hasChanges).toBe(false)
    expect(res.week).toBe('2026-10-23')
    expect(fs.readFileSync(report, 'utf8')).toBe(before)
  })
})

// ---- Con archivo de datos/radar ----

const A_NOW = new Date('2026-10-23T13:00:00Z')
const other = (id: string) => PERSON.replace('id: p', `id: ${id}`).replace('name: "P"', `name: "${id.toUpperCase()}"`).replace('  youtube: https://www.youtube.com/@p', `  x: https://x.com/${id}`)

function archived(source: string, n: number, extra: Partial<ArchivedItem> = {}): ArchivedItem {
  return {
    title: `Video ${source} ${n}`, url: `https://www.youtube.com/watch?v=${source}${n}`, source,
    publishedAt: `2026-10-2${n}T10:00:00.000Z`, excerpt: 'MCP y foo', topics: ['mcp'], terms: ['foo'], eje: 'herramientas', taggedAt: '2026-10-22T12:00:00Z', ...extra,
  }
}

function makeArchive(items: ArchivedItem[]): string {
  const dir = makeDir({})
  fs.mkdirSync(path.join(dir, 'items'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'items', '2026-10-22.json'), JSON.stringify({ day: '2026-10-22', items }))
  return dir
}

const ARCHIVE_ITEMS = [
  archived('p', 1), archived('q', 1), archived('r', 2),
  archived('blog', 2, { url: 'https://blog.example.com/sin-etiqueta', topics: [], terms: [] }),
  archived('p', 0, { url: 'https://blog.example.com/viejo', publishedAt: '2026-08-01T00:00:00.000Z', seeded: true }),
]

const PREV: RadarFrontmatter = {
  week: '2026-10-16', from: '2026-10-09', sourcesChecked: 3, items: [], proposals: [],
  trends: [
    { keys: ['term:foo'], label: 'Foo', kind: 'nueva', summary: 'Foo crece.', evidence: ['https://a.example.com/1', 'https://a.example.com/2'], creators: 3, mentions: [0, 0, 0, 0, 0, 0, 1, 3], learn: { videos: [{ url: 'https://a.example.com/1', source: 'p' }] } },
    { keys: ['term:bar'], label: 'Bar', kind: 'nueva', summary: 'Bar crece.', evidence: ['https://a.example.com/3', 'https://a.example.com/4'], creators: 3, mentions: [0, 0, 0, 0, 0, 0, 4, 6], learn: { videos: [{ url: 'https://a.example.com/3', source: 'p' }] } },
  ],
  continuing: [], cooled: [],
  generated: { by: 'radar-agent', model: 'claude-opus-5-5', at: '2026-10-16T13:00:00Z' },
}

const ARCHIVE_FILES = {
  ...BASE_FILES,
  'people/q.mdx': other('q'),
  'people/r.mdx': other('r'),
  'radar/2026-10-16.mdx': renderReport(PREV, 'Semana anterior.'),
}

const TREND_JUDGEMENT: Judgement = {
  ...JUDGEMENT,
  items: [{ url: 'https://www.youtube.com/watch?v=p1', topics: ['mcp'], relevance: 'high', summary: 'MCP en video.' }],
  statusChanges: [],
  highlights: [],
  trends: [{
    keys: ['node:mcp'], label: 'MCP en todas partes', eje: 'herramientas', summary: 'Tres referentes hablan de MCP la misma semana.',
    evidence: ['https://www.youtube.com/watch?v=p1', 'https://www.youtube.com/watch?v=q1', 'https://inventado.example.com/z'],
    learn: { node: 'mcp', videos: ['https://www.youtube.com/watch?v=q1'], path: null },
  }],
}

describe('runRadar con archivo', () => {
  it('con archivo, runRadar no llama a fetch para los feeds y pasa los candidatos al juez', async () => {
    const dir = makeDir(ARCHIVE_FILES)
    const urls: string[] = []
    const base = fakeFetch(ROUTES)
    const fetch = (async (input: RequestInfo | URL, init?: RequestInit) => { urls.push(String(input)); return base(input, init) }) as FetchFn
    const { client, calls } = fakeClient(TREND_JUDGEMENT)
    const res = await runRadar({ contentDir: dir, archiveDir: makeArchive(ARCHIVE_ITEMS), now: A_NOW, fetch, client, write: false })

    expect(urls.some((u) => u.includes('feeds/videos.xml') || u.includes('blog.example.com'))).toBe(false)
    expect(calls).toHaveLength(1)
    const msg = calls[0].messages[0].content
    expect(msg).toContain('"key":"node:mcp"')
    expect(msg).toContain('## Rutas')
    // la semana excluye los sembrados y prioriza los etiquetados
    expect(msg).not.toContain('https://blog.example.com/viejo')
    const itemsJson = JSON.parse(msg.split(/## Ítems de los últimos 7 días \(\d+\)\n\n/)[1]) as { url: string }[]
    expect(itemsJson.map((i) => i.url)).toEqual([
      'https://www.youtube.com/watch?v=r2', 'https://www.youtube.com/watch?v=p1', 'https://www.youtube.com/watch?v=q1', 'https://blog.example.com/sin-etiqueta',
    ])
    expect(res.report!.sourcesChecked).toBe(4)
  })

  it('el informe guarda trends, continuing y cooled y el MDX resultante carga con loadCatalog', async () => {
    const dir = makeDir(ARCHIVE_FILES)
    const res = await runRadar({ contentDir: dir, archiveDir: makeArchive(ARCHIVE_ITEMS), now: A_NOW, fetch: fakeFetch(ROUTES), client: fakeClient(TREND_JUDGEMENT).client, write: true })

    expect(res.report!.trends).toHaveLength(1)
    expect(res.report!.history).toBe(0)
    expect(res.report!.trends[0]).toMatchObject({
      keys: ['node:mcp'], kind: 'semana', creators: 3,
      evidence: ['https://www.youtube.com/watch?v=p1', 'https://www.youtube.com/watch?v=q1'],
      learn: { node: 'mcp', videos: [{ url: 'https://www.youtube.com/watch?v=q1', source: 'q' }] },
    })
    expect(res.report!.continuing.map((c) => c.keys)).toEqual([['term:foo']])
    expect(res.report!.cooled.map((c) => c.keys)).toEqual([['term:bar']])
    expect(res.discarded.some((d) => d.includes('inventado.example.com'))).toBe(false)

    const cat = loadCatalog(dir)
    const report = cat.reports.find((r) => r.week === '2026-10-23')!
    expect(report.trends.map((t) => t.label)).toEqual(['MCP en todas partes'])
    expect(report.history).toBe(0)
    expect(report.continuing[0]).toMatchObject({ label: 'Foo', since: '2026-10-16' })
    expect(report.cooled[0]).toMatchObject({ label: 'Bar', since: '2026-10-16' })
    expect(res.prBody).toContain('### Tendencias')
  })
})

const TRABAJO_ITEMS = [
  archived('p', 1, { trabajo: ['revision'] }), archived('q', 1, { trabajo: ['revision', 'harness'] }), archived('r', 2),
  archived('blog', 2, { url: 'https://blog.example.com/sin-etiqueta', topics: [], terms: [] }),
]
const TRABAJO_JUDGEMENT: Judgement = {
  ...TREND_JUDGEMENT, items: [], trends: [],
  trabajo: {
    lectura: 'La revisión de código de agentes ganó terreno.',
    items: [
      { url: 'https://www.youtube.com/watch?v=p1', subtema: 'revision', summary: 'Muestra cómo se revisa el código que escribe un agente.' },
      { url: 'https://www.youtube.com/watch?v=q1', subtema: 'harness', summary: 'Cuenta cómo se arma el entorno del agente.' },
    ],
  },
}
const noFeeds: FetchFn = (async () => new Response('no', { status: 404 })) as FetchFn

describe('runRadar con archivo: trabajo', () => {
  it('con archivo, el informe lleva trabajo con conteos', async () => {
    const dir = makeDir(ARCHIVE_FILES)
    const { client, calls } = fakeClient(TRABAJO_JUDGEMENT)
    const res = await runRadar({ contentDir: dir, archiveDir: makeArchive(TRABAJO_ITEMS), now: A_NOW, fetch: fakeFetch(ROUTES), client, write: true })
    expect(calls[1].messages[0].content).toContain('## Candidatos de trabajo')
    const t = res.report!.trabajo!
    expect(t.items.map((i) => i.url)).toEqual(['https://www.youtube.com/watch?v=p1', 'https://www.youtube.com/watch?v=q1'])
    expect(t.conteos.subtemas.revision.piezas[7]).toBe(2)
    expect(t.conteos.subtemas.harness.fuentes[7]).toBe(1)
    expect(t.conteos.total[7]).toBe(4)
    expect(t.conteos.history).toBe(0)
    // el MDX escrito carga con el esquema
    const loaded = loadCatalog(dir).reports.find((r) => r.week === '2026-10-23')!
    expect(loaded.trabajo!.conteos.subtemas.revision.piezas[7]).toBe(2)
    expect(loaded.trabajo!.lectura).toContain('revisión')
  })

  it('sin sección de trabajo el MDX no lleva la clave trabajo', async () => {
    const dir = makeDir(ARCHIVE_FILES)
    await runRadar({ contentDir: dir, archiveDir: makeArchive(ARCHIVE_ITEMS), now: A_NOW, fetch: fakeFetch(ROUTES), client: fakeClient(TREND_JUDGEMENT).client, write: true })
    expect(fs.readFileSync(path.join(dir, 'radar/2026-10-23.mdx'), 'utf8')).not.toMatch(/^trabajo:/m)
  })

  it('una semana solo con sección de trabajo publica informe', async () => {
    const dir = makeDir({ ...BASE_FILES, 'people/q.mdx': other('q'), 'people/r.mdx': other('r') })
    const empty: Judgement = { ...TRABAJO_JUDGEMENT, summary: '', statusChanges: [], highlights: [], newNodes: [] }
    const res = await runRadar({ contentDir: dir, archiveDir: makeArchive(TRABAJO_ITEMS), now: A_NOW, fetch: noFeeds, client: fakeClient(empty).client, write: false })
    expect(res.hasChanges).toBe(true)
    expect(res.report!.items).toEqual([])
    expect(res.report!.proposals).toEqual([])
    expect(res.report!.trabajo!.items).toHaveLength(2)
  })

  it('con solo candidatos de trabajo (sin ítems ni tendencias) llama al juez', async () => {
    const dir = makeDir({ ...BASE_FILES, 'people/q.mdx': other('q'), 'people/r.mdx': other('r') })
    const only = [archived('p', 1, { trabajo: ['revision'], topics: [], terms: [] }), archived('q', 1, { trabajo: ['revision'], topics: [], terms: [] })]
    const { client, calls } = fakeClient(TRABAJO_JUDGEMENT)
    await runRadar({ contentDir: dir, archiveDir: makeArchive(only), now: A_NOW, fetch: noFeeds, client, write: false })
    expect(calls).toHaveLength(2)
  })
})

describe('runRadar con archivo: trabajo no se repite entre informes', () => {
  it('una pieza de trabajo del informe anterior no es candidata esta semana', async () => {
    const prev = { ...PREV, trends: [], trabajo: {
      lectura: 'Antes.',
      items: [
        { title: 'Ya', url: 'https://www.youtube.com/watch?v=p1', source: 'p', publishedAt: '2026-10-16', subtema: 'revision' as const, summary: 's' },
        { title: 'Ya 2', url: 'https://www.youtube.com/watch?v=q1', source: 'q', publishedAt: '2026-10-16', subtema: 'revision' as const, summary: 's' },
      ],
      conteos: { subtemas: Object.fromEntries(['delegacion', 'revision', 'harness', 'fabricas', 'roles', 'aprendizaje', 'desgaste', 'no-programadores', 'confianza'].map((k) => [k, { piezas: new Array(8).fill(0), fuentes: new Array(8).fill(0) }])), total: new Array(8).fill(0), history: 0 },
    } } as unknown as RadarFrontmatter
    const dir = makeDir({ ...ARCHIVE_FILES, 'radar/2026-10-16.mdx': renderReport(prev, 'Anterior.') })
    const { client, calls } = fakeClient(TRABAJO_JUDGEMENT)
    await runRadar({ contentDir: dir, archiveDir: makeArchive([...TRABAJO_ITEMS, archived('r', 1, { trabajo: ['revision'] })]), now: A_NOW, fetch: noFeeds, client, write: false })
    const msg = calls[1].messages[0].content
    const cands = JSON.parse(msg.split('## Candidatos de trabajo\n\n')[1].split('\n\n')[0]) as { url: string }[]
    expect(cands.map((c) => c.url)).toContain('https://www.youtube.com/watch?v=r1')
    expect(cands.map((c) => c.url)).not.toContain('https://www.youtube.com/watch?v=p1')
    expect(cands.map((c) => c.url)).not.toContain('https://www.youtube.com/watch?v=q1')
  })
})

describe('weekFromArchive: trabajo de informes anteriores', () => {
  it('una pieza que ya salió como trabajo en un informe anterior no se manda como ítem técnico', () => {
    const prev = { ...PREV, trends: [], trabajo: {
      lectura: 'Antes.',
      items: [
        { title: 'Ya', url: 'https://www.youtube.com/watch?v=p1', source: 'p', publishedAt: '2026-10-16', subtema: 'revision' as const, summary: 's' },
        { title: 'Ya 2', url: 'https://www.youtube.com/watch?v=z9', source: 'z', publishedAt: '2026-10-16', subtema: 'revision' as const, summary: 's' },
      ],
      conteos: { subtemas: Object.fromEntries(['delegacion', 'revision', 'harness', 'fabricas', 'roles', 'aprendizaje', 'desgaste', 'no-programadores', 'confianza'].map((k) => [k, { piezas: new Array(8).fill(0), fuentes: new Array(8).fill(0) }])), total: new Array(8).fill(0), history: 0 },
    } } as unknown as RadarFrontmatter
    const cat = loadCatalog(makeDir({ ...ARCHIVE_FILES, 'radar/2026-10-16.mdx': renderReport(prev, 'Anterior.') }))
    const urls = weekFromArchive([archived('p', 1), archived('q', 1)], cat, A_NOW).map((i) => i.url)
    expect(urls).toEqual(['https://www.youtube.com/watch?v=q1'])
  })
})

describe('runRadar con archivo: piezas pendientes de etiquetar para trabajo', () => {
  it('avisa en el PR cuántas piezas de la semana no tienen la etiqueta de trabajo', async () => {
    const dir = makeDir(ARCHIVE_FILES)
    const res = await runRadar({ contentDir: dir, archiveDir: makeArchive(TRABAJO_ITEMS), now: A_NOW, fetch: noFeeds, client: fakeClient(TRABAJO_JUDGEMENT).client, write: false })
    // r2 y la del blog no traen `trabajo`; p1 y q1 sí
    expect(res.prBody).toContain('**Pendientes de etiquetar para trabajo:** 2 piezas de la semana (corre radar-backfill-trabajo si son muchas)')
  })
  it('sin pendientes no agrega la línea', async () => {
    const dir = makeDir(ARCHIVE_FILES)
    const all = TRABAJO_ITEMS.map((i) => ({ ...i, trabajo: i.trabajo ?? [] }))
    const res = await runRadar({ contentDir: dir, archiveDir: makeArchive(all), now: A_NOW, fetch: noFeeds, client: fakeClient(TRABAJO_JUDGEMENT).client, write: false })
    expect(res.prBody).not.toContain('Pendientes de etiquetar')
  })
})

describe('weekFromArchive', () => {
  it('toma 8 días: no pierde lo publicado entre la recolección diaria (12:00) y el semanal (13:00) de hace una semana', () => {
    const cat = loadCatalog(makeDir(ARCHIVE_FILES))
    const at = (iso: string) => archived('p', 9, { url: `https://x.example.com/${iso}`, publishedAt: iso })
    const urls = weekFromArchive([at('2026-10-16T12:30:00.000Z'), at('2026-10-15T14:00:00.000Z'), at('2026-10-14T12:00:00.000Z')], cat, A_NOW).map((i) => i.url)
    expect(urls).toEqual(['https://x.example.com/2026-10-16T12:30:00.000Z', 'https://x.example.com/2026-10-15T14:00:00.000Z'])
  })
})

describe('runRadar con archivo: fallos de fuentes', () => {
  it('el semanal suma los fallos de los últimos 7 días del archivo, sin duplicar, y los lista en el PR', async () => {
    const archiveDir = makeArchive(ARCHIVE_ITEMS)
    writeFailures(archiveDir, '2026-10-15', ['viejo: 500 (https://viejo/feed)'])
    writeFailures(archiveDir, '2026-10-20', ['blog: 404 (https://blog/feed)'])
    writeFailures(archiveDir, '2026-10-23', ['blog: 404 (https://blog/feed)', 'hn: timeout (https://hn)'])
    const res = await runRadar({ contentDir: makeDir(ARCHIVE_FILES), archiveDir, now: A_NOW, fetch: fakeFetch(ROUTES), client: fakeClient(TREND_JUDGEMENT).client, write: false })
    expect(res.failures).toEqual(['blog: 404 (https://blog/feed)', 'hn: timeout (https://hn)'])
    expect(res.prBody).toContain('### Fuentes con error\n\n- blog: 404 (https://blog/feed)\n- hn: timeout (https://hn)')
  })
})

describe('renderPrBody: trabajo', () => {
  it('renderPrBody lista las piezas de trabajo bajo ### El trabajo con IA', () => {
    const base = { ...PREV, week: '2026-10-23' }
    const subtemas = Object.fromEntries(['delegacion', 'revision', 'harness', 'fabricas', 'roles', 'aprendizaje', 'desgaste', 'no-programadores', 'confianza'].map((k) => [k, { piezas: new Array(8).fill(0), fuentes: new Array(8).fill(0) }]))
    const report = {
      ...base,
      trabajo: {
        lectura: 'Más revisión de código.',
        items: [
          { title: 'Revisar agentes', url: 'https://a.example.com/r', source: 'p', publishedAt: '2026-10-20', subtema: 'revision', summary: 's' },
          { title: 'Armar el harness', url: 'https://a.example.com/h', source: 'p', publishedAt: '2026-10-21', subtema: 'harness', summary: 's' },
        ],
        conteos: { subtemas, total: new Array(8).fill(0), history: 0 },
      },
    } as RadarFrontmatter
    const body = renderPrBody({ report, summary: 'Resumen.', discarded: [], failures: [] })
    expect(body).toContain('### El trabajo con IA\n\nMás revisión de código.\n\n- **Revisión y verificación**: [Revisar agentes](https://a.example.com/r)')
    expect(body).toContain(`**${TRABAJO_INFO.harness.label}**: [Armar el harness](https://a.example.com/h)`)
    expect(renderPrBody({ report: base, summary: 'R.', discarded: [], failures: [] })).not.toContain('El trabajo con IA')
  })
})

describe('renderPrBody', () => {
  it('el cuerpo del PR lista las tendencias', () => {
    const report: RadarFrontmatter = {
      ...PREV, week: '2026-10-23',
      trends: [
        { ...PREV.trends[0], label: 'Foo', kind: 'nueva', creators: 4 },
        { ...PREV.trends[1], label: 'Bar', kind: 'semana', creators: 3 },
      ],
      continuing: [{ keys: ['term:baz'], label: 'Baz', since: '2026-10-09', creators: 5, mentions: [0, 0, 0, 0, 0, 0, 2, 4] }],
      cooled: [{ keys: ['term:qux'], label: 'Qux', since: '2026-10-02', creators: 1, mentions: [0, 0, 0, 0, 0, 0, 0, 0] }],
    }
    const body = renderPrBody({ report, summary: 'Resumen.', discarded: [], failures: [] })
    expect(body).toContain('### Tendencias\n\n- **Foo** (nueva, en 4 creadores)\n- **Bar** (tema de la semana, en 3 creadores)')
    expect(body).toContain('### Siguen subiendo\n\n- **Baz**')
    expect(body).toContain('### Se enfriaron\n\n- **Qux**')
    expect(body.indexOf('### Tendencias')).toBeGreaterThan(body.indexOf('Resumen.'))

    const none = renderPrBody({ report: { ...report, trends: [], continuing: [], cooled: [] }, summary: 'Resumen.', discarded: [], failures: [] })
    expect(none).not.toContain('### Tendencias')
    expect(none).not.toContain('### Siguen subiendo')
    expect(none).not.toContain('### Se enfriaron')
  })
})
