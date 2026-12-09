import { describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TrabajoReportSection } from '@/components/trabajo-section'
import { TrabajoSeries } from '@/components/trabajo-series'
import { TRABAJO_SUBTEMAS, TRABAJO_INFO } from '@/lib/content/enums'
import { sparkline } from '@/lib/radar'
import type { TrabajoSection } from '@/lib/content/schema'

const zeros = [0, 0, 0, 0, 0, 0, 0, 0]
const subtemas = Object.fromEntries(TRABAJO_SUBTEMAS.map((k) => [k, { piezas: zeros, fuentes: zeros }])) as TrabajoSection['conteos']['subtemas']
subtemas.revision = { piezas: [0, 0, 0, 0, 0, 1, 3, 14], fuentes: [0, 0, 0, 0, 0, 1, 2, 9] }
subtemas.harness = { piezas: [0, 0, 0, 0, 0, 0, 1, 5], fuentes: [0, 0, 0, 0, 0, 0, 1, 1] }
subtemas.roles = { piezas: [0, 0, 0, 0, 0, 0, 1, 8], fuentes: [0, 0, 0, 0, 0, 0, 1, 4] }
const conteos: TrabajoSection['conteos'] = { subtemas, total: [0, 0, 0, 0, 0, 1, 5, 27], history: 8 }
const trabajo: TrabajoSection = {
  lectura: 'La revisión pesa más que escribir.',
  items: [
    { title: 'Revisar código de agentes', url: 'https://a.com/1', source: 'hn', publishedAt: '2026-12-02', subtema: 'revision', summary: 'Sobre revisar.' },
    { title: 'Roles que cambian', url: 'https://a.com/2', source: 'sin-ficha', publishedAt: '2026-12-03', subtema: 'roles', summary: 'Sobre roles.' },
  ],
  conteos,
}

describe('TrabajoSeries', () => {
  it('una fila por subtema, ordenadas por piezas de la última semana', () => {
    const html = renderToStaticMarkup(createElement(TrabajoSeries, { conteos }))
    expect(html.match(/data-testid="trabajo-fila"/g)).toHaveLength(TRABAJO_SUBTEMAS.length)
    const pos = (k: 'revision' | 'roles' | 'harness') => html.indexOf(TRABAJO_INFO[k].label)
    expect(pos('revision')).toBeLessThan(pos('roles'))
    expect(pos('roles')).toBeLessThan(pos('harness'))
    expect(html).toContain('14 piezas (52 %) · 9 fuentes esta semana')
    expect(html).toContain('5 piezas (19 %) · 1 fuente esta semana')
  })
  it('omite el porcentaje cuando la semana no tiene piezas', () => {
    const vacio: TrabajoSection['conteos'] = { subtemas, total: zeros, history: 8 }
    const html = renderToStaticMarkup(createElement(TrabajoSeries, { conteos: vacio }))
    expect(html).not.toContain('%')
    expect(html).toContain('14 piezas · 9 fuentes esta semana')
  })
  it('dibuja la sparkline con proporciones y conserva los valores absolutos en el aria-label', () => {
    const subs = { ...subtemas, revision: { piezas: [1, 1, 0, 0, 0, 0, 0, 2], fuentes: zeros } }
    // misma cantidad absoluta, pero la proporción cae de 100 % a 2 %
    const c: TrabajoSection['conteos'] = { subtemas: subs, total: [1, 1, 1, 1, 1, 1, 1, 100], history: 8 }
    const html = renderToStaticMarkup(createElement(TrabajoSeries, { conteos: c }))
    expect(html).toContain('Piezas en 8 semanas: 1, 1, 0, 0, 0, 0, 0, 2')
    const spark = (html.match(/aria-label="Piezas en 8 semanas: 1, 1, 0, 0, 0, 0, 0, 2"[^>]*>([^<]*)</) ?? [])[1]
    expect(spark).toBe(sparkline([1, 1, 0, 0, 0, 0, 0, 0.02]))
    expect(spark).not.toBe(sparkline([1, 1, 0, 0, 0, 0, 0, 2]))
  })
})

describe('TrabajoReportSection', () => {
  const html = renderToStaticMarkup(createElement(TrabajoReportSection, { trabajo, sourceName: (id: string) => (id === 'hn' ? 'Hacker News' : id) }))
  it('muestra la lectura, cada pieza con su subtema y su fuente, y la serie', () => {
    expect(html).toContain('La revisión pesa más que escribir.')
    expect(html).toContain('Revisar código de agentes')
    expect(html).toContain(TRABAJO_INFO.revision.label)
    expect(html).toContain('Hacker News')
    expect(html).toContain('sin-ficha')
    expect(html).toContain('Sobre roles.')
    expect(html).toContain('14 piezas (52 %) · 9 fuentes esta semana')
  })
  it('lleva id="trabajo" y el título de la sección', () => {
    expect(html).toContain('id="trabajo"')
    expect(html).toContain('<h2 class="text-xl font-semibold">El trabajo con IA</h2>')
  })
  it('muestra la nota de historial cuando hay menos de 4 semanas', () => {
    expect(html).not.toContain('Acumulando historial')
    const corto = renderToStaticMarkup(createElement(TrabajoReportSection, { trabajo: { ...trabajo, conteos: { ...conteos, history: 2 } }, sourceName: (id: string) => id }))
    expect(corto).toContain('Acumulando historial (2 de 4 semanas)')
  })
})
