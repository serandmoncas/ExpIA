import fs from 'node:fs'
import { z } from 'zod/v4'
import { normalizeUrl } from './collect'
import type { EvalSample } from './eval-sample'

export const goldenSchema = z.object({
  labeledBy: z.string(),
  labeledAt: z.string(),
  labels: z.array(z.object({ url: z.string(), include: z.boolean() })),
})

export type Golden = z.infer<typeof goldenSchema>

const key = (url: string) => normalizeUrl(url) ?? url

/** Lee y valida el golden set contra la muestra; falla antes de gastar una llamada a la API. */
export function loadGolden(file: string, sample: EvalSample): Golden {
  if (!fs.existsSync(file)) throw new Error(`No existe el golden set: ${file}`)
  const parsed = goldenSchema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')))
  if (!parsed.success) throw new Error(`${file} no cumple el esquema del golden set: ${parsed.error.message}`)
  if (parsed.data.labels.length === 0) throw new Error(`${file} está sin etiquetas`)
  const inSample = new Set(sample.items.map((i) => key(i.url)))
  const seen = new Set<string>()
  for (const { url } of parsed.data.labels) {
    if (!inSample.has(key(url))) throw new Error(`La etiqueta de ${url} no corresponde a ningún ítem de la muestra`)
    if (seen.has(key(url))) throw new Error(`Etiqueta duplicada para ${url}`)
    seen.add(key(url))
  }
  return parsed.data
}
