import { z } from 'zod'
import {
  KINDS, AUDIENCES, LEVELS, STATUSES, LICENSES, PRICINGS, LANGUAGES, PERSON_KINDS, HIGHLIGHT_FORMATS,
  RELEVANCES, PROPOSAL_TYPES, GENERATORS, EJES, TREND_KINDS, TRABAJO_SUBTEMAS,
} from './enums'
import { parseReleased } from '@/lib/dates'

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'debe ser kebab-case')
// js-yaml con JSON_SCHEMA deja 2020-05-22 como texto, pero `2020` llega como número
const yamlString = z.union([z.string(), z.number()]).transform(String)

const released = yamlString.refine((s) => {
  try {
    parseReleased(s)
    return true
  } catch {
    return false
  }
}, 'debe ser YYYY, YYYY-MM o YYYY-MM-DD válido')

const added = yamlString.refine((s) => /^\d{4}-\d{2}-\d{2}$/.test(s), 'debe ser YYYY-MM-DD')

const reviewSchema = z
  .array(z.object({ question: z.string().min(1).max(200), answer: z.string().min(1).max(400) }).strict())
  .min(2)
  .max(3)

export const nodeFrontmatterSchema = z
  .object({
    id,
    title: z.string().min(1),
    kind: z.enum(KINDS),
    category: z.array(z.string()).min(1),
    released,
    origin: z.string().optional(),
    audience: z.array(z.enum(AUDIENCES)).min(1),
    level: z.enum(LEVELS),
    requires: z.array(id).default([]),
    related: z.array(id).default([]),
    status: z.enum(STATUSES),
    license: z.enum(LICENSES).optional(),
    pricing: z.enum(PRICINGS).optional(),
    links: z
      .object({
        docs: z.string().url().optional(),
        paper: z.string().url().optional(),
        repo: z.string().url().optional(),
        site: z.string().url().optional(),
      })
      .strict()
      .default({}),
    summary: z.string().min(1).max(160),
    review: reviewSchema.optional(),
    verified: z.boolean(),
    added,
  })
  .strict()

export const taxonomySchema = z.object({
  categories: z
    .array(z.object({ id, label: z.string().min(1), color: z.string().regex(/^#[0-9a-fA-F]{6}$/) }))
    .min(1),
})

const url = z.string().url()

export const personFrontmatterSchema = z
  .object({
    id,
    name: z.string().min(1),
    kind: z.enum(PERSON_KINDS),
    languages: z.array(z.enum(LANGUAGES)).min(1),
    topics: z.array(id).min(1),
    audience: z.array(z.enum(AUDIENCES)).min(1),
    level: z.enum(LEVELS),
    ejes: z.array(z.enum(EJES)).min(1).optional(),
    summary: z.string().min(1).max(160),
    platforms: z
      .object({
        youtube: url.optional(),
        x: url.optional(),
        linkedin: url.optional(),
        github: url.optional(),
        blog: url.optional(),
        podcast: url.optional(),
        newsletter: url.optional(),
        site: url.optional(),
      })
      .strict()
      .refine((p) => Object.values(p).some(Boolean), 'debe tener al menos una plataforma'),
    highlights: z
      .array(
        z
          .object({
            title: z.string().min(1),
            url,
            format: z.enum(HIGHLIGHT_FORMATS),
            topic: id.optional(),
            language: z.enum(LANGUAGES).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(5),
    feeds: z.object({ youtubeChannelId: z.string().optional(), rss: url.optional() }).strict().optional(),
    verified: z.boolean(),
    added,
  })
  .strict()

export type NodeFrontmatter = z.infer<typeof nodeFrontmatterSchema>
export type Category = z.infer<typeof taxonomySchema>['categories'][number]
export type PersonFrontmatter = z.infer<typeof personFrontmatterSchema>
export type ReviewItem = NonNullable<NodeFrontmatter['review']>[number]

export const pathFrontmatterSchema = z
  .object({
    id,
    title: z.string().min(1),
    audience: z.array(z.enum(AUDIENCES)).min(1),
    goal: z.string().min(1).max(160),
    after: id.optional(),
    steps: z.array(z.object({ node: id, note: z.string().min(1).max(280).optional() }).strict()).min(3).max(12),
  })
  .strict()

export type PathFrontmatter = z.infer<typeof pathFrontmatterSchema>

const name = z.string().min(1)

export const sourceSchema = z.discriminatedUnion('kind', [
  z.object({ id, name, kind: z.literal('rss'), url }).strict(),
  z.object({ id, name, kind: z.literal('hackernews'), minPoints: z.number().int().positive(), keywords: z.array(z.string().min(1)).min(1) }).strict(),
  z.object({ id, name, kind: z.literal('github'), minStars: z.number().int().positive(), topics: z.array(z.string().min(1)).min(1) }).strict(),
])

export const sourcesSchema = z.object({ sources: z.array(sourceSchema).min(1) }).strict()

const reportItemSchema = z
  .object({
    title: z.string().min(1),
    url,
    source: id,
    publishedAt: added,
    topics: z.array(id).min(1),
    relevance: z.enum(RELEVANCES),
    summary: z.string().min(1).max(280),
  })
  .strict()

const proposalSchema = z
  .object({
    type: z.enum(PROPOSAL_TYPES),
    target: id,
    from: z.enum(STATUSES).optional(),
    to: z.enum(STATUSES).optional(),
    reason: z.string().min(1),
    evidence: z.array(url).min(1),
  })
  .strict()
  .refine((p) => p.type !== 'status' || (p.from !== undefined && p.to !== undefined), {
    message: 'un cambio de estado requiere from y to',
    path: ['from'],
  })

const mentionsSchema = z.array(z.number().int().nonnegative()).length(8)

const trendSchema = z
  .object({
    keys: z.array(z.string().min(1)).min(1),
    label: z.string().min(1),
    eje: z.enum(EJES).optional(),
    kind: z.enum(TREND_KINDS),
    summary: z.string().min(1).max(280),
    evidence: z.array(url).min(2).max(5),
    creators: z.number().int().nonnegative(),
    mentions: mentionsSchema,
    learn: z
      .object({ node: id.optional(), videos: z.array(z.object({ url, source: id }).strict()).min(1).max(2), path: id.optional() })
      .strict(),
  })
  .strict()

// since: fecha del informe donde se reportó por primera vez
const followUpSchema = z
  .object({
    keys: z.array(z.string().min(1)).min(1),
    label: z.string().min(1),
    since: added,
    creators: z.number().int().nonnegative(),
    mentions: mentionsSchema,
  })
  .strict()

// Sección «El trabajo con IA»: piezas elegidas por el juez y cifras que calcula el código
export const trabajoSectionSchema = z
  .object({
    lectura: z.string().min(1).max(400),
    items: z
      .array(
        z
          .object({
            title: z.string().min(1),
            url,
            source: id,
            publishedAt: added,
            subtema: z.enum(TRABAJO_SUBTEMAS),
            summary: z.string().min(1).max(280),
          })
          .strict(),
      )
      .min(2)
      .max(5),
    conteos: z
      .object({
        subtemas: z
          .object(Object.fromEntries(TRABAJO_SUBTEMAS.map((k) => [k, z.object({ piezas: mentionsSchema, fuentes: mentionsSchema }).strict()])) as Record<(typeof TRABAJO_SUBTEMAS)[number], z.ZodObject<{ piezas: typeof mentionsSchema; fuentes: typeof mentionsSchema }, 'strict'>>)
          .strict(),
        total: mentionsSchema,
        history: z.number().int().min(0).max(8),
      })
      .strict(),
  })
  .strict()

export const radarFrontmatterSchema = z
  .object({
    week: added,
    from: added,
    sourcesChecked: z.number().int().nonnegative(),
    items: z.array(reportItemSchema).max(15).default([]),
    proposals: z.array(proposalSchema).default([]),
    trends: z.array(trendSchema).max(5).default([]),
    continuing: z.array(followUpSchema).default([]),
    cooled: z.array(followUpSchema).default([]),
    // semanas de historial del archivo; solo lo escribe el radar con archivo
    history: z.number().int().min(0).max(8).optional(),
    trabajo: trabajoSectionSchema.optional(),
    generated: z.object({ by: z.enum(GENERATORS), model: z.string().optional(), at: z.string().min(1) }).strict(),
  })
  .strict()

export type Source = z.infer<typeof sourceSchema>
export type RadarFrontmatter = z.infer<typeof radarFrontmatterSchema>
export type ReportItem = RadarFrontmatter['items'][number]
export type Proposal = RadarFrontmatter['proposals'][number]
export type TrabajoSection = z.infer<typeof trabajoSectionSchema>
export type TrendEntry = z.infer<typeof trendSchema>
export type FollowUp = z.infer<typeof followUpSchema>
