import { describe, it, expect, beforeEach } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { loadGolden } from '@/scripts/radar/eval-golden'
import type { EvalSample } from '@/scripts/radar/eval-sample'

const sample: EvalSample = {
  createdAt: '2026-11-29T00:00:00.000Z',
  seed: 1,
  source: 'datos/radar',
  items: [
    { title: 'A', url: 'https://a.com/1', source: 's', publishedAt: '2026-11-28', excerpt: '' },
    { title: 'B', url: 'https://b.com/2', source: 's', publishedAt: '2026-11-28', excerpt: '' },
  ],
}

let dir: string
const write = (data: unknown) => {
  const file = path.join(dir, 'golden.json')
  fs.writeFileSync(file, JSON.stringify(data))
  return file
}
const base = { labeledBy: 'Sergio Monsalve', labeledAt: '2026-11-30T15:00:00.000Z' }

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'golden-'))
})

describe('loadGolden', () => {
  it('falla con un mensaje que nombra la ruta si el archivo no existe', () => {
    const file = path.join(dir, 'no-existe.json')
    expect(() => loadGolden(file, sample)).toThrow(file)
  })

  it('falla y nombra la URL si una etiqueta no está en la muestra', () => {
    const file = write({ ...base, labels: [{ url: 'https://otra.com/x', include: true }] })
    expect(() => loadGolden(file, sample)).toThrow('https://otra.com/x')
  })

  it('falla si una URL tiene dos etiquetas', () => {
    const file = write({ ...base, labels: [{ url: 'https://a.com/1', include: true }, { url: 'https://a.com/1', include: false }] })
    expect(() => loadGolden(file, sample)).toThrow(/duplicada/)
  })

  it('falla si no cumple el esquema', () => {
    const file = write({ ...base, labels: [{ url: 'https://a.com/1', include: 'sí' }] })
    expect(() => loadGolden(file, sample)).toThrow(/esquema/)
  })

  it('falla si no hay ninguna etiqueta', () => {
    expect(() => loadGolden(write({ ...base, labels: [] }), sample)).toThrow(/sin etiquetas/)
  })

  it('devuelve el golden set válido', () => {
    const data = { ...base, labels: [{ url: 'https://a.com/1', include: true }] }
    expect(loadGolden(write(data), sample)).toEqual(data)
  })
})
