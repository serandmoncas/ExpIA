import { nodeFrontmatterSchema, type NodeFrontmatter, type ReportItem, type TrabajoSection, type TrendEntry } from '@/lib/content/schema'
import type { Status } from '@/lib/content/enums'
import type { Highlight, Person } from '@/lib/content/types'
import { isAdjacentStatus } from '@/lib/radar'
import { splitSectionsBy } from '@/lib/content/sections'
import { normalizeUrl, type RawItem } from './collect'
import type { Judgement } from './judge'
import type { ConteosTrabajo, TrabajoCandidato } from './trabajo'
import { statsForKeys, type Candidate, type Key, type KeyStats } from './trends'

export const LIMITS = { items: 15, statusChanges: 5, newNodes: 3, highlights: 5, trends: 5 } as const
const MAX_HIGHLIGHTS = 5

export interface ValidationContext {
  items: RawItem[]
  nodes: { id: string; status: Status }[]
  people: Person[]
  categoryIds: string[]
  today: string
  candidates: Candidate[]
  stats: Map<Key, KeyStats>
  /** URLs normalizadas no sembradas de las últimas 2 semanas */
  archiveUrls: Set<string>
  personIds: Set<string>
  paths: { id: string; nodes: string[] }[]
}

export interface StatusChange { nodeId: string; from: Status; to: Status; reason: string; evidence: string[] }
export interface NewNode { front: NodeFrontmatter; sections: { purpose: string; usage: string; nonTechnical: string }; reason: string; evidence: string[] }
export interface HighlightProposal { personId: string; highlight: Highlight; reason: string; evidence: string[] }

export interface ValidatedJudgement {
  summary: string
  items: ReportItem[]
  statusChanges: StatusChange[]
  newNodes: NewNode[]
  highlights: HighlightProposal[]
  trends: TrendEntry[]
  discarded: string[]
}

// Un título ## fuera de bloques de código rompería las reglas de secciones del cargador
const hasH2 = (text: string) => splitSectionsBy(text, {} as Record<never, string>).unknown.length > 0

function demoteH2(text: string): string {
  let inFence = false
  return text
    .split('\n')
    .map((line) => {
      if (/^\s*(```|~~~)/.test(line)) inFence = !inFence
      return !inFence && /^## /.test(line) ? `#${line}` : line
    })
    .join('\n')
}

// Descarta (nunca corrige) todo lo que el modelo no pueda respaldar con la entrada
export function validateJudgement(j: Judgement, ctx: ValidationContext): ValidatedJudgement {
  const inputByUrl = new Map(ctx.items.map((i) => [i.url, i]))
  const find = (url: string) => inputByUrl.get(normalizeUrl(url) ?? url)
  const nodeStatus = new Map(ctx.nodes.map((n) => [n.id, n.status]))
  const peopleById = new Map(ctx.people.map((p) => [p.id, p]))
  const categories = new Set(ctx.categoryIds)
  const discarded: string[] = []
  const reject = (what: string, why: string) => discarded.push(`${what} — ${why}`)
  const evidenceProblem = (ev: string[]): string | null => {
    if (ev.length === 0) return 'sin evidencia'
    const missing = ev.find((u) => !find(u))
    return missing ? `evidencia fuera de la entrada: ${missing}` : null
  }
  const resolveEvidence = (ev: string[]) => [...new Set(ev.map((u) => find(u)!.url))]

  const items: ReportItem[] = []
  for (const it of j.items) {
    const label = `ítem ${it.url}`
    const src = find(it.url)
    if (!src) { reject(label, 'URL no incluida en la entrada'); continue }
    if (items.some((x) => x.url === src.url)) { reject(label, 'duplicado'); continue }
    const unknown = it.topics.filter((t) => !nodeStatus.has(t))
    if (it.topics.length === 0) { reject(label, 'sin temas'); continue }
    if (unknown.length) { reject(label, `temas inexistentes: ${unknown.join(', ')}`); continue }
    const summary = it.summary.trim()
    if (!summary || summary.length > 280) { reject(label, 'resumen vacío o de más de 280 caracteres'); continue }
    if (items.length >= LIMITS.items) { reject(label, `supera el tope de ${LIMITS.items}`); continue }
    items.push({
      title: src.title, url: src.url, source: src.source, publishedAt: src.publishedAt.slice(0, 10),
      topics: [...new Set(it.topics)], relevance: it.relevance, summary,
    })
  }

  const statusChanges: StatusChange[] = []
  for (const c of j.statusChanges) {
    const label = `estado de ${c.nodeId}`
    const from = nodeStatus.get(c.nodeId)
    if (!from) { reject(label, 'el nodo no existe'); continue }
    if (!isAdjacentStatus(from, c.to)) { reject(label, `${from} → ${c.to} no es un paso adyacente`); continue }
    const problem = evidenceProblem(c.evidence)
    if (problem) { reject(label, problem); continue }
    if (statusChanges.some((s) => s.nodeId === c.nodeId)) { reject(label, 'duplicado'); continue }
    if (statusChanges.length >= LIMITS.statusChanges) { reject(label, `supera el tope de ${LIMITS.statusChanges}`); continue }
    statusChanges.push({ nodeId: c.nodeId, from, to: c.to, reason: c.reason, evidence: resolveEvidence(c.evidence) })
  }

  const newNodes: NewNode[] = []
  for (const n of j.newNodes) {
    const label = `nodo nuevo ${n.id}`
    if (nodeStatus.has(n.id) || newNodes.some((x) => x.front.id === n.id)) { reject(label, 'el id ya existe'); continue }
    const badRefs = [...n.requires, ...n.related].filter((r) => !nodeStatus.has(r))
    if (badRefs.length) { reject(label, `referencias inexistentes: ${badRefs.join(', ')}`); continue }
    const badCats = n.category.filter((c) => !categories.has(c))
    if (badCats.length) { reject(label, `categorías inexistentes: ${badCats.join(', ')}`); continue }
    const problem = evidenceProblem(n.evidence)
    if (problem) { reject(label, problem); continue }
    if (![n.purpose, n.usage, n.nonTechnical].every((s) => s.trim())) { reject(label, 'falta el texto de alguna sección'); continue }
    if ([n.purpose, n.usage, n.nonTechnical].some(hasH2)) { reject(label, 'una sección incluye un título ## (usa ### o texto)'); continue }
    const parsed = nodeFrontmatterSchema.safeParse({
      id: n.id, title: n.title, kind: n.kind, category: n.category, released: n.released, audience: n.audience,
      level: n.level, requires: n.requires, related: n.related, status: n.status, summary: n.summary,
      verified: false, added: ctx.today,
    })
    if (!parsed.success) { reject(label, parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')); continue }
    if (newNodes.length >= LIMITS.newNodes) { reject(label, `supera el tope de ${LIMITS.newNodes}`); continue }
    newNodes.push({
      front: parsed.data,
      sections: { purpose: n.purpose.trim(), usage: n.usage.trim(), nonTechnical: n.nonTechnical.trim() },
      reason: n.reason,
      evidence: resolveEvidence(n.evidence),
    })
  }

  const highlights: HighlightProposal[] = []
  for (const h of j.highlights) {
    const label = `recurso para ${h.personId}`
    const person = peopleById.get(h.personId)
    const src = find(h.url)
    if (!person) { reject(label, 'el referente no existe'); continue }
    if (!src) { reject(label, 'URL no incluida en la entrada'); continue }
    if (src.source !== person.id) { reject(label, 'el ítem no es de este referente'); continue }
    const already = person.highlights.some((x) => (normalizeUrl(x.url) ?? x.url) === src.url) || highlights.some((x) => x.highlight.url === src.url)
    if (already) { reject(label, 'el recurso ya existe'); continue }
    if (h.topic && !nodeStatus.has(h.topic)) { reject(label, `tema inexistente: ${h.topic}`); continue }
    const pending = highlights.filter((x) => x.personId === person.id).length
    if (person.highlights.length + pending >= MAX_HIGHLIGHTS) { reject(label, `el referente ya tiene ${MAX_HIGHLIGHTS} recursos`); continue }
    if (highlights.length >= LIMITS.highlights) { reject(label, `supera el tope de ${LIMITS.highlights}`); continue }
    highlights.push({
      personId: person.id,
      highlight: { title: src.title, url: src.url, format: h.format, ...(h.topic ? { topic: h.topic } : {}) },
      reason: h.reason,
      evidence: [src.url],
    })
  }

  // Tendencias: las claves, las URLs y las cifras salen del código; el modelo solo elige y redacta
  const candidateByKey = new Map(ctx.candidates.map((c) => [c.key, c]))
  const sourceByUrl = new Map<string, string>()
  for (const it of ctx.items) sourceByUrl.set(it.url, it.source)
  for (const c of ctx.candidates) for (const s of c.samples) sourceByUrl.set(normalizeUrl(s.url) ?? s.url, s.source)
  const inArchive = (urls: string[]) => [...new Set(urls.map((u) => normalizeUrl(u) ?? u))].filter((u) => ctx.archiveUrls.has(u))
  const newNodeIds = new Set(newNodes.map((n) => n.front.id))
  const pathById = new Map(ctx.paths.map((p) => [p.id, p]))

  const drop = (label: string, why: string) => discarded.push(`${label}: ${why}`)
  const trends: TrendEntry[] = []
  for (const t of j.trends) {
    const label = `tendencia "${t.label}"`
    const badKey = t.keys.find((k) => !candidateByKey.has(k))
    if (t.keys.length === 0) { drop(label, 'sin claves'); continue }
    if (badKey) { drop(label, `clave "${badKey}" no es candidata`); continue }
    if (t.keys.some((k) => trends.some((x) => x.keys.includes(k)))) { drop(label, 'clave repetida en otra tendencia'); continue }
    const summary = t.summary.trim()
    if (!t.label.trim() || !summary || summary.length > 280) { drop(label, 'etiqueta o resumen vacío, o resumen de más de 280 caracteres'); continue }
    const evidence = inArchive(t.evidence).slice(0, 5)
    if (evidence.length < 2) { drop(label, 'menos de 2 URLs de evidencia en el archivo'); continue }
    // el autor sale del mapa url → fuente del código; solo cuentan los referentes
    const videos = inArchive(t.learn.videos)
      .map((url) => ({ url, source: sourceByUrl.get(url) ?? '' }))
      .filter((v) => ctx.personIds.has(v.source))
      .slice(0, 2)
    if (videos.length === 0) { drop(label, 'ningún video de un referente en el archivo'); continue }
    if (trends.length >= LIMITS.trends) { drop(label, `supera el tope de ${LIMITS.trends}`); continue }
    const node = t.learn.node && (nodeStatus.has(t.learn.node) || newNodeIds.has(t.learn.node)) ? t.learn.node : undefined
    const path = node && t.learn.path && pathById.get(t.learn.path)?.nodes.includes(node) ? t.learn.path : undefined
    const keys = [...new Set(t.keys)]
    const stats = statsForKeys(ctx.stats, keys)
    trends.push({
      keys, label: t.label.trim(), eje: t.eje ?? undefined, kind: candidateByKey.get(keys[0])!.kind,
      summary, evidence, creators: stats.creators2w.length, mentions: stats.mentions,
      learn: { node, videos, path },
    })
  }

  // El resumen no se descarta: perderlo dejaría el informe sin contexto; se bajan sus títulos a ###
  let summary = j.summary.trim()
  if (hasH2(summary)) {
    summary = demoteH2(summary)
    reject('resumen semanal', 'tenía títulos ##; se convirtieron en ###')
  }
  return { summary, items, statusChanges, newNodes, highlights, trends, discarded }
}

export type TrabajoValidated = Omit<TrabajoSection, 'conteos'>

export interface TrabajoContext {
  candidatos: TrabajoCandidato[]
  conteos: ConteosTrabajo
  /** URLs de los ítems técnicos del informe: una pieza no sale en las dos secciones */
  itemUrls: Set<string>
}

const MAX_TRABAJO_ITEMS = 5

// Descarta (nunca corrige): las piezas salen de los candidatos y las cifras de la lectura, de los conteos
export function validateTrabajo(t: Judgement['trabajo'], ctx: TrabajoContext): { section: TrabajoValidated | null; discarded: string[] } {
  if (!t) return { section: null, discarded: [] }
  const discarded: string[] = []
  const drop = (what: string, why: string) => discarded.push(`${what} — ${why}`)
  const none = () => ({ section: null, discarded })

  const lectura = t.lectura.trim()
  if (!lectura || lectura.length > 400) { drop('sección de trabajo', 'lectura vacía o de más de 400 caracteres'); return none() }
  // el encabezado del mensaje dice «8 semanas»: el largo de la ventana también es una cifra válida
  const allowed = new Set<number>([...ctx.conteos.total, ctx.conteos.history, ctx.conteos.total.length])
  for (const s of Object.values(ctx.conteos.subtemas)) for (const n of [...s.piezas, ...s.fuentes]) allowed.add(n)
  const stray = (lectura.match(/\d+/g) ?? []).find((n) => !allowed.has(Number(n)))
  if (stray !== undefined) { drop('sección de trabajo', `la lectura cita ${stray}, que no está en los conteos`); return none() }

  const byUrl = new Map(ctx.candidatos.map((c) => [normalizeUrl(c.url) ?? c.url, c]))
  const itemUrls = new Set([...ctx.itemUrls].map((u) => normalizeUrl(u) ?? u))
  const items: TrabajoValidated['items'] = []
  for (const it of t.items) {
    const label = `pieza de trabajo ${it.url}`
    const url = normalizeUrl(it.url) ?? it.url
    const cand = byUrl.get(url)
    if (!cand) { drop(label, 'URL fuera de los candidatos de trabajo'); continue }
    if (items.some((x) => x.url === url)) { drop(label, 'duplicado'); continue }
    if (itemUrls.has(url)) { drop(label, 'ya está en los ítems técnicos'); continue }
    if (!cand.subtemas.includes(it.subtema)) { drop(label, `la pieza no trata el subtema ${it.subtema}`); continue }
    const summary = it.summary.trim()
    if (!summary || summary.length > 280) { drop(label, 'resumen vacío o de más de 280 caracteres'); continue }
    if (items.length >= MAX_TRABAJO_ITEMS) { drop(label, `supera el tope de ${MAX_TRABAJO_ITEMS}`); continue }
    items.push({ title: cand.title, url, source: cand.source, publishedAt: cand.publishedAt.slice(0, 10), subtema: it.subtema, summary })
  }
  if (items.length < 2) { drop('sección de trabajo', `quedaron ${items.length} piezas válidas; se necesitan al menos 2`); return none() }
  return { section: { lectura, items }, discarded }
}
