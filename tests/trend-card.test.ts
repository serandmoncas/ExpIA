import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TrendCard } from '@/components/trend-card'
import type { TrendEntry } from '@/lib/content/schema'

const trend: TrendEntry = {
  keys: ['node:mcp'], label: 'MCP', kind: 'nueva', summary: 's', evidence: ['https://a.com/1', 'https://a.com/2'], creators: 3,
  mentions: [0, 0, 0, 0, 0, 0, 1, 2],
  learn: { videos: [{ url: 'https://www.youtube.com/watch?v=1', source: 'ana' }, { url: 'https://www.youtube.com/watch?v=2', source: 'sin-ficha' }] },
}

describe('TrendCard', () => {
  it('"Para aprender" nombra al referente de cada video y, si no lo conoce, muestra su id', () => {
    const html = renderToStaticMarkup(createElement(TrendCard, { trend, topicTitles: {}, pathTitles: {}, personNames: { ana: 'Ana Pérez' } }))
    expect(html).toContain('▶ Ana Pérez')
    expect(html).toContain('▶ sin-ficha')
    expect(html).not.toContain('Ver video')
  })
})
