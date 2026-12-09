import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { backfillTrabajo } from '@/scripts/radar/backfill-trabajo'
import { readArchiveByDay, writeDay, type ArchivedItem } from '@/scripts/radar/archive'
import type { JudgeClient } from '@/scripts/radar/judge'
import { BASE_FILES, makeDir } from './helpers/radar-content'

const NOW = new Date('2026-10-22T12:00:00Z')
const item = (url: string, over: Partial<ArchivedItem> = {}): ArchivedItem => ({
  title: 't', url, source: 'blog', publishedAt: '2026-08-01T00:00:00.000Z', excerpt: '', topics: ['rag'], terms: [], eje: null, taggedAt: '2026-08-02T00:00:00.000Z', ...over,
})

describe('backfillTrabajo', () => {
  it('etiqueta todo lo que falte, incluida seed.json, y deja intacto lo que ya tiene trabajo', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expia-backfill-'))
    writeDay(dir, 'seed', [item('https://a.example.com/semilla', { seeded: true })])
    writeDay(dir, '2026-08-01', [
      item('https://a.example.com/falta'),
      item('https://a.example.com/sin-etiquetar', { topics: [], taggedAt: null }),
      item('https://a.example.com/listo', { trabajo: ['roles'] }),
    ])
    const sent: string[] = []
    const client = {
      beta: { messages: { parse: async (p: { messages: { content: string }[] }) => {
        const items = JSON.parse(p.messages[0].content.split('\n\n').pop()!) as { url: string }[]
        sent.push(...items.map((i) => i.url))
        return { stop_reason: 'end_turn', parsed_output: { items: items.map((i) => ({ url: i.url, topics: ['mcp'], terms: [], eje: null, trabajo: ['harness'] })) } }
      } } },
    } as unknown as JudgeClient

    const res = await backfillTrabajo({ archiveDir: dir, contentDir: makeDir(BASE_FILES), client, now: NOW })
    expect(res).toEqual({ tagged: 3, pending: 0 })
    expect(sent.sort()).toEqual(['https://a.example.com/falta', 'https://a.example.com/semilla', 'https://a.example.com/sin-etiquetar'])
    const days = readArchiveByDay(dir)
    expect(days.get('seed')![0].trabajo).toEqual(['harness'])
    const d = days.get('2026-08-01')!
    expect(d.find((i) => i.url.endsWith('/listo'))!.trabajo).toEqual(['roles'])
    expect(d.find((i) => i.url.endsWith('/falta'))!.trabajo).toEqual(['harness'])
    expect(d.find((i) => i.url.endsWith('/falta'))!.topics).toEqual(['rag'])
  })

  it('cuenta como pendientes los que el modelo no devuelve', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'expia-backfill-'))
    writeDay(dir, '2026-08-01', [item('https://a.example.com/falta')])
    const client = { beta: { messages: { parse: async () => { throw new Error('sin llave') } } } } as unknown as JudgeClient
    const res = await backfillTrabajo({ archiveDir: dir, contentDir: makeDir(BASE_FILES), client, now: NOW })
    expect(res).toEqual({ tagged: 0, pending: 1 })
  })
})
