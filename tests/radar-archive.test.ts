import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { readArchive, readArchiveByDay, writeDay, archivedUrls, seedFromReports, writeFailures, readFailures, type ArchivedItem } from '@/scripts/radar/archive'
import type { Report } from '@/lib/content/types'

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'radar-archive-'))
const item = (url: string, publishedAt = '2026-11-01', over: Partial<ArchivedItem> = {}): ArchivedItem => ({
  title: url, url, source: 's', publishedAt, excerpt: '', topics: [], terms: [], eje: null, taggedAt: null, ...over,
})
const report = (items: Array<{ url: string; publishedAt: string; topics: string[] }>): Report =>
  ({
    generated: { at: '2026-10-20T08:00:00Z' },
    summary: 's',
    items: items.map((i) => ({ title: i.url, url: i.url, source: 'blog', publishedAt: i.publishedAt, topics: i.topics, relevance: 3, summary: 'resumen' })),
  }) as unknown as Report

describe('archive', () => {
  it('readArchive de un directorio inexistente devuelve []', () => {
    expect(readArchive(path.join(tmp(), 'nada'))).toEqual([])
  })

  it('writeDay dos veces el mismo día fusiona y no duplica URLs', () => {
    const dir = tmp()
    writeDay(dir, '2026-11-01', [item('https://a.com/x', '2026-11-01'), item('https://b.com/y', '2026-11-01')])
    const file = writeDay(dir, '2026-11-01', [item('https://a.com/x?utm_source=rss'), item('https://c.com/z', '2026-11-02')])
    expect(file).toBe(path.join(dir, 'items', '2026-11-01.json'))
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    expect(data.day).toBe('2026-11-01')
    expect(data.items.map((i: ArchivedItem) => i.url)).toEqual(['https://c.com/z', 'https://a.com/x?utm_source=rss', 'https://b.com/y'])
  })

  it('seedFromReports siembra una sola vez y marca seeded', () => {
    const dir = tmp()
    const reports = [report([{ url: 'https://a.com/1', publishedAt: '2026-10-10', topics: ['agentes'] }])]
    expect(seedFromReports(dir, reports)).toBe(1)
    expect(seedFromReports(dir, reports)).toBe(0)
    const [it0] = readArchive(dir)
    expect(it0).toMatchObject({ seeded: true, terms: [], eje: null, taggedAt: '2026-10-20T08:00:00Z', topics: ['agentes'], excerpt: 'resumen' })
  })

  it('readArchive devuelve los ítems de todos los días, incluida la semilla', () => {
    const dir = tmp()
    seedFromReports(dir, [report([{ url: 'https://a.com/1', publishedAt: '2026-10-10', topics: [] }])])
    writeDay(dir, '2026-11-01', [item('https://b.com/2')])
    writeDay(dir, '2026-11-02', [item('https://c.com/3')])
    const all = readArchive(dir)
    expect(all.map((i) => i.url).sort()).toEqual(['https://a.com/1', 'https://b.com/2', 'https://c.com/3'])
    expect(archivedUrls(all).has('https://b.com/2')).toBe(true)
  })

  it('writeDay: el ítem entrante reemplaza al existente (re-etiquetado)', () => {
    const dir = tmp()
    writeDay(dir, '2026-11-01', [item('https://a.com/x')])
    writeDay(dir, '2026-11-01', [item('https://a.com/x?utm_source=rss', '2026-11-01', { terms: ['mcp'], eje: 'herramientas', taggedAt: '2026-11-03T00:00:00Z' })])
    const all = readArchive(dir)
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ terms: ['mcp'], eje: 'herramientas', taggedAt: '2026-11-03T00:00:00Z' })
  })

  it('readArchiveByDay agrupa por el día del archivo, no por publishedAt', () => {
    const dir = tmp()
    writeDay(dir, '2026-11-01', [item('https://a.com/x', '2026-11-02')])
    seedFromReports(dir, [report([{ url: 'https://s.com/1', publishedAt: '2026-10-10', topics: [] }])])
    const byDay = readArchiveByDay(dir)
    expect(byDay.get('2026-11-01')?.map((i) => i.url)).toEqual(['https://a.com/x'])
    expect(byDay.get('seed')).toHaveLength(1)
    expect(byDay.has('2026-11-02')).toBe(false)
  })
})

describe('fallos de fuentes en el archivo', () => {
  it('writeFailures guarda failures/<día>.json y readFailures une los días desde sinceDay sin duplicar', () => {
    const dir = tmp()
    expect(readFailures(dir, '2026-10-01')).toEqual([])
    writeFailures(dir, '2026-10-15', ['viejo: 500'])
    writeFailures(dir, '2026-10-20', ['blog: 404 (https://b/feed)', 'hn: timeout'])
    writeFailures(dir, '2026-10-21', ['blog: 404 (https://b/feed)'])
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'failures', '2026-10-20.json'), 'utf8'))).toEqual({ day: '2026-10-20', failures: ['blog: 404 (https://b/feed)', 'hn: timeout'] })
    expect(readFailures(dir, '2026-10-17')).toEqual(['blog: 404 (https://b/feed)', 'hn: timeout'])
    // el mismo día se reescribe con lo último
    writeFailures(dir, '2026-10-21', [])
    expect(readFailures(dir, '2026-10-21')).toEqual([])
  })
})

describe('writeJudgeRun', () => {
  it('escribe judge-runs/<semana>.json con semana, modelo, fecha, entrada y salida', async () => {
    const { writeJudgeRun } = await import('@/scripts/radar/archive')
    const { EMPTY_JUDGEMENT } = await import('@/scripts/radar/judge')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'judge-run-'))
    const input = { items: [], nodes: [], people: [], categories: [], candidates: [], paths: [] }
    const file = writeJudgeRun(dir, '2026-12-04', { model: 'claude-opus-5-5', at: '2026-12-04T13:00:00.000Z', input, output: EMPTY_JUDGEMENT })
    expect(file).toBe(path.join(dir, 'judge-runs', '2026-12-04.json'))
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ week: '2026-12-04', model: 'claude-opus-5-5', at: '2026-12-04T13:00:00.000Z', input, output: EMPTY_JUDGEMENT })
  })
})
