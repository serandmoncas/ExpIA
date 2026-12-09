import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod/v4'
import { EJES, TRABAJO_INFO, TRABAJO_SUBTEMAS, type Eje, type TrabajoSubtema } from '@/lib/content/enums'
import type { JudgeClient } from './judge'
import type { ArchivedItem } from './archive'

export const TAG_MODEL = 'claude-haiku-5-5'
const BATCH_SIZE = 100
const MAX_TOPICS = 4
const MAX_TERMS = 3
const MAX_TRABAJO = 2

const TRABAJO_LISTA = TRABAJO_SUBTEMAS.map((id) => `  - ${id} (${TRABAJO_INFO[id].label}): ${TRABAJO_INFO[id].definicion}`).join('\n')

export const TAG_PROMPT = `Eres el etiquetador del radar de ExpIA, un sitio en español para aprender inteligencia artificial.

Recibes el catálogo de temas (IDs) y una lista de ítems (url, título, extracto). Para cada ítem devuelve:
- topics: los IDs del catálogo que el ítem realmente trata (hasta 4). Si ninguno aplica, una lista vacía.
- terms: hasta 3 términos libres, en español y en minúsculas, para conceptos importantes que NO estén en el catálogo (por ejemplo "fabricas de software"). Si no hay, una lista vacía.
- eje: uno de arquitectura, herramientas, novedades o interfaces; null si ninguno encaja.
- trabajo: los subtemas de trabajo con IA que el ítem realmente trata (0 a 2; un tutorial de una herramienta no cuenta, solo cuenta si habla de cómo cambia la forma de trabajar). Si no trata del trabajo con IA, una lista vacía. Usa solo estos IDs:
${TRABAJO_LISTA}

Reglas:
- Devuelve la url de cada ítem exactamente como la recibiste. No inventes URLs ni ítems.
- Usa solo IDs que existan en el catálogo.`

const tagSchema = z.object({
  items: z.array(z.object({
    url: z.string(),
    topics: z.array(z.string()),
    terms: z.array(z.string()),
    eje: z.enum(EJES).nullable(),
    trabajo: z.array(z.string()),
  })),
})

export function needsTagging(item: ArchivedItem): boolean {
  return item.taggedAt === null || item.trabajo === undefined
}

export function normalizeTerm(t: string): string {
  const n = t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
  return n.length > 60 ? '' : n
}

async function tagBatch(client: JudgeClient, batch: ArchivedItem[], nodeIds: string[], now: Date): Promise<ArchivedItem[]> {
  try {
    const response = await client.beta.messages.parse({
      model: TAG_MODEL,
      max_tokens: 16000,
      system: TAG_PROMPT,
      messages: [{
        role: 'user',
        content: [
          '## Catálogo de temas', JSON.stringify(nodeIds),
          `## Ítems (${batch.length})`, JSON.stringify(batch.map((i) => ({ url: i.url, title: i.title, excerpt: i.excerpt }))),
        ].join('\n\n'),
      }],
      output_config: { format: betaZodOutputFormat(tagSchema) },
    })
    if (response.stop_reason === 'refusal' || !response.parsed_output) return batch
    const known = new Set(nodeIds)
    const byUrl = new Map(response.parsed_output.items.map((r) => [r.url, r]))
    return batch.map((item) => {
      const r = byUrl.get(item.url)
      if (!r) return item
      // sin trabajo (ausente o no es arreglo): el campo queda ausente para que se reintente
      const trabajo = Array.isArray(r.trabajo) ? [...new Set(r.trabajo.filter((t): t is TrabajoSubtema => (TRABAJO_SUBTEMAS as readonly string[]).includes(t)))].slice(0, MAX_TRABAJO) : undefined
      // pieza ya etiquetada: solo se agrega trabajo
      if (item.taggedAt !== null) return trabajo ? { ...item, trabajo } : item
      const terms = [...new Set(r.terms.map(normalizeTerm).filter(Boolean))].slice(0, MAX_TERMS)
      const eje: Eje | null = (EJES as readonly string[]).includes(r.eje ?? '') ? r.eje : null
      return { ...item, topics: [...new Set(r.topics.filter((t) => known.has(t)))].slice(0, MAX_TOPICS), terms, eje, taggedAt: now.toISOString(), ...(trabajo ? { trabajo } : {}) }
    })
  } catch {
    return batch
  }
}

export async function tagItems(client: JudgeClient, items: ArchivedItem[], nodeIds: string[], now: Date): Promise<ArchivedItem[]> {
  const out: ArchivedItem[] = []
  for (let i = 0; i < items.length; i += BATCH_SIZE) {
    out.push(...(await tagBatch(client, items.slice(i, i + BATCH_SIZE), nodeIds, now)))
  }
  return out
}
