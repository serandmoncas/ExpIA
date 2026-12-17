import type Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
// El helper del SDK solo acepta esquemas de zod 4; zod 3.25 los incluye en la subruta zod/v4
import { z } from 'zod/v4'
import { EJES, TRABAJO_SUBTEMAS, KINDS, AUDIENCES, LEVELS, STATUSES, HIGHLIGHT_FORMATS, RELEVANCES } from '@/lib/content/enums'
import { normalizeUrl, type RawItem } from './collect'
import type { Candidate, Key } from './trends'
import type { ConteosTrabajo, TrabajoCandidato } from './trabajo'
import type { TrendKind } from '@/lib/content/enums'

export const MODEL = 'claude-opus-5-5'
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01'

// La API compila cada esquema a una gramática con tamaño máximo: con la sección de trabajo dentro
// rechaza la petición («The compiled grammar is too large»). Por eso trabajo va en otra llamada.
export const mainSchema = z.object({
  summary: z.string(),
  items: z.array(z.object({
    url: z.string(),
    topics: z.array(z.string()),
    relevance: z.enum(RELEVANCES),
    summary: z.string(),
  })),
  statusChanges: z.array(z.object({
    nodeId: z.string(),
    to: z.enum(STATUSES),
    reason: z.string(),
    evidence: z.array(z.string()),
  })),
  newNodes: z.array(z.object({
    id: z.string(),
    title: z.string(),
    kind: z.enum(KINDS),
    category: z.array(z.string()),
    released: z.string(),
    audience: z.array(z.enum(AUDIENCES)),
    level: z.enum(LEVELS),
    requires: z.array(z.string()),
    related: z.array(z.string()),
    status: z.enum(['emerging', 'rising']),
    summary: z.string(),
    purpose: z.string(),
    usage: z.string(),
    nonTechnical: z.string(),
    reason: z.string(),
    evidence: z.array(z.string()),
  })),
  highlights: z.array(z.object({
    personId: z.string(),
    url: z.string(),
    format: z.enum(HIGHLIGHT_FORMATS),
    topic: z.string().optional(),
    reason: z.string(),
  })),
  trends: z.array(z.object({
    keys: z.array(z.string()),
    label: z.string(),
    eje: z.enum(EJES).nullable(),
    summary: z.string(),
    evidence: z.array(z.string()),
    learn: z.object({
      node: z.string().nullable(),
      videos: z.array(z.string()),
      path: z.string().nullable(),
    }),
  })),
})

export const trabajoSchema = z.object({
  trabajo: z.object({
    lectura: z.string(),
    items: z.array(z.object({ url: z.string(), subtema: z.enum(TRABAJO_SUBTEMAS), summary: z.string() })),
  }).nullable(),
})

export type Judgement = z.infer<typeof mainSchema> & z.infer<typeof trabajoSchema>

export const EMPTY_JUDGEMENT: Judgement = { summary: '', items: [], statusChanges: [], newNodes: [], highlights: [], trends: [], trabajo: null }

export interface JudgeInput {
  items: RawItem[]
  nodes: { id: string; title: string; status: string; level: string; summary: string }[]
  people: { id: string; name: string; topics: string[]; highlightCount: number }[]
  categories: { id: string; label: string }[]
  candidates: { key: Key; kind: TrendKind; mentions: number[]; creators: number; samples: Candidate['samples'] }[]
  paths: { id: string; title: string; nodes: string[] }[]
  trabajo?: { candidatos: TrabajoCandidato[]; conteos: ConteosTrabajo }
}

export type JudgeClient = { beta: { messages: Pick<Anthropic['beta']['messages'], 'parse'> } }

export class JudgeError extends Error {
  name = 'JudgeError'
}

export const SYSTEM_PROMPT = `Eres el editor del radar semanal de ExpIA, un sitio en español para aprender inteligencia artificial. Su público incluye perfiles técnicos, personas no técnicas y estudiantes.

Recibes el catálogo actual (nodos con su estado), los referentes y los ítems publicados en los últimos 7 días por fuentes curadas. Devuelve:

1. items: hasta 15 ítems realmente relevantes para alguien que aprende o trabaja con IA. Para cada uno: los temas del catálogo que toca (IDs existentes), la relevancia (high: cambia cómo se trabaja o se entiende un tema; medium: vale la pena conocerlo) y un resumen en español neutro de máximo 280 caracteres que explique por qué importa.
2. summary: el resumen de la semana en Markdown, de 1 a 3 párrafos, en español, sin títulos.
3. statusChanges: cambios de estado de nodos existentes, solo cuando la evidencia de esta semana lo justifique. Los estados, en orden, son emerging (recién aparece), rising (adopción creciente), mainstream (uso establecido) y declining (perdiendo uso). Solo se puede mover un paso.
4. newNodes: conceptos o herramientas significativos que aún no están en el catálogo (máximo 3). Escribe en español las tres secciones: purpose (para qué sirve), usage (cómo se usa) y nonTechnical (explicación para no técnicos), cada una de 1 a 3 párrafos en Markdown sin títulos. category, requires y related solo con IDs existentes; released en formato YYYY-MM; status emerging o rising; summary de máximo 160 caracteres; id en kebab-case.
5. highlights: recursos destacados para un referente (máximo 5), solo con ítems cuya fuente (source) es ese referente.
6. trends: hasta 5 tendencias, elegidas solo entre los candidatos de la sección "Candidatos a tendencia". Usa sus key tal cual; si varias claves son sinónimos o el mismo concepto, agrúpalas en una sola tendencia. Para cada una: label en español; eje (arquitectura, herramientas, novedades o interfaces, o null si ninguno aplica); summary de máximo 280 caracteres sobre por qué importa a quien desarrolla software con IA; evidence con 2 a 5 URLs tomadas de los samples; y learn con node (un nodo del catálogo o el id de un newNodes de esta misma respuesta, o null), videos (1 o 2 URLs de los samples cuya fuente sea un referente) y path (la ruta que contenga ese nodo, o null). Prefiere menos tendencias con evidencia sólida; un lanzamiento de una sola semana no es una tendencia.

Reglas:
- Usa solo URLs que aparezcan en la lista de ítems o en los samples de los candidatos. Cualquier otra URL se descarta.
- Cada propuesta necesita evidencia: URLs de ítems de esta semana.
- Prefiere no proponer a proponer con poca evidencia. Una semana sin cambios es un resultado válido.
- Ignora ofertas de empleo, contenido promocional sin sustancia y noticias sin relación con la IA.`

export const TRABAJO_PROMPT = `Eres el editor del radar semanal de ExpIA, un sitio en español para aprender inteligencia artificial. Escribes la sección "El trabajo con IA".

Devuelve trabajo: de 3 a 5 piezas elegidas solo entre los "Candidatos de trabajo", que muestran cómo se trabaja con IA (no qué herramientas existen). Para cada una: la url tal cual, el subtema (uno de los que la pieza ya trae) y un summary de máximo 280 caracteres que diga qué revela sobre cómo trabajamos, no qué es la herramienta. Además, la lectura: 2 o 3 frases, máximo 400 caracteres, que usa solo cifras de la tabla de conteos (el último valor de cada arreglo es esta semana); no inventes ni calcules otras, y no incluyas ningún otro número: ni años ni versiones de modelos. Sin candidatos, devuelve null.

Reglas:
- Usa solo URLs de los "Candidatos de trabajo". Cualquier otra URL se descarta.
- Ignora ofertas de empleo y contenido promocional sin sustancia.`

export function buildUserMessage(input: JudgeInput): string {
  return [
    '## Categorías', JSON.stringify(input.categories),
    '## Nodos del catálogo', JSON.stringify(input.nodes),
    '## Referentes', JSON.stringify(input.people),
    '## Candidatos a tendencia', JSON.stringify(input.candidates),
    '## Rutas', JSON.stringify(input.paths),
    `## Ítems de los últimos 7 días (${input.items.length})`, JSON.stringify(input.items),
  ].join('\n\n')
}

export function buildTrabajoMessage(trabajo: NonNullable<JudgeInput['trabajo']>): string {
  return [
    '## Candidatos de trabajo', JSON.stringify(trabajo.candidatos),
    '## Conteos de trabajo (8 semanas, [7] = esta semana)', JSON.stringify(trabajo.conteos),
  ].join('\n\n')
}

async function ask<T extends z.ZodType>(client: JudgeClient, system: string, content: string, schema: T): Promise<z.infer<T>> {
  const response = await client.beta.messages.parse({
    model: MODEL,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: 'default',
    system,
    messages: [{ role: 'user', content }],
    output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
  })
  if (response.stop_reason === 'refusal') throw new JudgeError('El modelo rechazó la petición (stop_reason: refusal)')
  if (response.stop_reason === 'max_tokens') throw new JudgeError('La respuesta se cortó por max_tokens')
  if (!response.parsed_output) throw new JudgeError('La respuesta no cumple el esquema')
  return response.parsed_output as z.infer<T>
}

export async function judge(client: JudgeClient, input: JudgeInput): Promise<Judgement> {
  const main = input.items.length || input.candidates.length
    ? await ask(client, SYSTEM_PROMPT, buildUserMessage(input), mainSchema)
    : EMPTY_JUDGEMENT
  // Una pieza no puede salir en las dos secciones: las ya elegidas dejan de ser candidatas
  const used = new Set(main.items.map((i) => normalizeUrl(i.url) ?? i.url))
  const candidatos = input.trabajo?.candidatos.filter((c) => !used.has(normalizeUrl(c.url) ?? c.url)) ?? []
  if (!input.trabajo || candidatos.length === 0) return { ...main, trabajo: null }
  const { trabajo } = await ask(client, TRABAJO_PROMPT, buildTrabajoMessage({ ...input.trabajo, candidatos }), trabajoSchema)
  return { ...main, trabajo }
}
