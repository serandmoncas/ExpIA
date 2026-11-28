import { describe, it, expect } from 'vitest'
import { loadCatalog } from '@/lib/content/load'
import { findUncoveredFundamentals } from '@/lib/people'
import { getLearningPath } from '@/lib/graph'

describe('content/ real', () => {
  it('pasa todas las reglas de integridad', () => {
    const catalog = loadCatalog()
    expect(catalog.nodes.length).toBeGreaterThan(0)
  })

  it('cada nodo fundamental tiene al menos un referente', () => {
    const { nodes, people } = loadCatalog()
    expect(findUncoveredFundamentals(nodes, people)).toEqual([])
  })

  it('el radar tiene fuentes y un informe con ítems de relevancia alta', () => {
    const { sources, reports } = loadCatalog()
    expect(sources.length).toBeGreaterThan(0)
    expect(reports.length).toBeGreaterThan(0)
    expect(reports[0].items.length).toBeGreaterThanOrEqual(3)
    expect(reports[0].items.some((i) => i.relevance === 'high')).toBe(true)
  })

  it('ninguna URL se repite entre informes', () => {
    const urls = loadCatalog().reports.flatMap((r) => r.items.map((i) => i.url))
    expect(new Set(urls).size).toBe(urls.length)
  })

  it('cada nodo tiene de 2 a 3 preguntas de repaso, salvo los propuestos por el radar', () => {
    const { nodes, reports } = loadCatalog()
    // Los nodos que llegan por el radar no traen preguntas hasta que alguien las escribe
    const fromRadar = new Set(reports.flatMap((r) => r.proposals.filter((p) => p.type === 'new-node').map((p) => p.target)))
    const missing = nodes.filter((n) => !fromRadar.has(n.id) && !n.review).map((n) => n.id)
    expect(missing).toEqual([])
  })

  it('las 4 rutas curadas cargan en orden de profundidad', () => {
    expect(loadCatalog().paths.map((p) => p.id)).toEqual(['fundamentos', 'construir-con-llms', 'ia-para-tu-negocio', 'construir-un-agente'])
  })

  it('toda ruta generada termina en su meta', () => {
    const { nodes } = loadCatalog()
    for (const n of nodes) expect(getLearningPath(nodes, n.id).at(-1)).toBe(n.id)
  })

  // Top 50 de YouTube (docs/referentes/2026-11-28-top-50-youtube.md)
  const TOP_50 = [
    'latent-space',
    'hamel-husain',
    'midudev',
    'mouredev',
    'codigofacilito',
    'claude-anthropic',
    'ai-engineer',
    'pragmatic-engineer',
    'indydevdan',
    'cole-medin',
    'matt-pocock',
    'modern-software-engineering',
    'arjancodes',
    'jo-van-eyck',
    'langchain-oficial',
    'arize-ai',
    'james-briggs',
    'adam-lucek',
    'bytebytego',
    'hello-interview',
    'sam-witteveen',
    'web-dev-cody',
    'dan-vega',
    'ray-fernando',
    'leon-van-zyl',
    'ras-mic',
    'chris-hay',
    'steve-sewell',
    'vercel-oficial',
    'kent-c-dodds',
    'brian-casel',
    'peter-yang',
    'tommy-geoco',
    'dive-club',
    'kole-jain',
    'syntax',
    'theo-t3gg',
    'developers-digest',
    'codelytv',
    'gentleman-programming',
    'joaquin-ruiz',
    'eric-risco',
    'web-reactiva',
    'bettatech',
    'holamundo',
    'carlos-azaustre',
    'fernando-herrera',
    'daniel-avila',
    'jonmircha',
    'manzdev',
  ]
  // IDs de canal que no se pudieron resolver: se excluyen de la comprobación del feed
  const WITHOUT_CHANNEL: string[] = []

  it('los 50 del top 50 están en el catálogo con ejes y canal', () => {
    const { people } = loadCatalog()
    const byId = new Map(people.map((p) => [p.id, p]))
    expect(TOP_50.filter((id) => !byId.has(id))).toEqual([])
    for (const id of TOP_50) {
      const p = byId.get(id)!
      expect(p.ejes?.length ?? 0, `${id} sin ejes`).toBeGreaterThanOrEqual(1)
      if (!WITHOUT_CHANNEL.includes(id)) expect(p.feeds?.youtubeChannelId, `${id} sin canal`).toBeTruthy()
    }
  })
})
