import type { Catalog } from '@/lib/content/types'
import { normalizeUrl, type RawItem } from './collect'
import { judge, MODEL, type JudgeClient } from './judge'
import { buildJudgeInput } from './pipeline'
import { validateJudgement } from './validate'
import { agreement, cohensKappa, confusion, wilson, type Confusion } from './eval-metrics'
import type { EvalSample } from './eval-sample'
import type { Golden } from './eval-golden'

export interface EvalRun { judged: Set<string> }

export interface EvalResult {
  at: string
  model: string
  n: number
  unlabeled: number
  runs: number
  confusion: Confusion
  agreement: number
  kappa: number | null
  ci: { low: number; high: number }
  disagreements: { url: string; title: string; human: boolean; judge: boolean }[]
}

export interface EvalDeps {
  client: JudgeClient
  catalog: Catalog
  sample: EvalSample
  golden: Golden
  now: Date
  batchSize?: number
  repeat?: number
}

const key = (url: string) => normalizeUrl(url) ?? url

/** Una corrida: el juez ve los ítems en lotes (sin candidatos a tendencia) y cuenta lo que sobrevive a la validación. */
async function runOnce(deps: EvalDeps, items: RawItem[], batchSize: number): Promise<EvalRun> {
  const { catalog, client, now } = deps
  const judged = new Set<string>()
  for (let start = 0; start < items.length; start += batchSize) {
    const batch = items.slice(start, start + batchSize)
    const judgement = await judge(client, buildJudgeInput(catalog, batch, []))
    const validated = validateJudgement(judgement, {
      items: batch,
      nodes: catalog.nodes,
      people: catalog.people,
      categoryIds: catalog.categories.map((c) => c.id),
      today: now.toISOString().slice(0, 10),
      candidates: [],
      stats: new Map(),
      archiveUrls: new Set(),
      personIds: new Set(catalog.people.map((p) => p.id)),
      paths: catalog.paths.map((p) => ({ id: p.id, nodes: p.steps.map((s) => s.node) })),
    })
    for (const it of validated.items) judged.add(key(it.url))
  }
  return { judged }
}

export async function runEval(deps: EvalDeps): Promise<EvalResult> {
  const batchSize = deps.batchSize ?? 15
  const repeat = deps.repeat ?? 1
  if (!Number.isInteger(repeat) || repeat < 1) throw new Error(`repeat debe ser un entero mayor o igual a 1 (llegó ${repeat})`)
  const labels = new Map(deps.golden.labels.map((l) => [key(l.url), l.include]))
  const items = deps.sample.items.filter((i) => labels.has(key(i.url)))

  // Secuencial a propósito: si una corrida falla, no se escribe nada parcial y no se gastan más llamadas
  const runs: EvalRun[] = []
  for (let r = 0; r < repeat; r++) runs.push(await runOnce(deps, items, batchSize))

  const rows = items.map((it) => {
    const votes = runs.filter((run) => run.judged.has(key(it.url))).length
    return { url: it.url, title: it.title, human: labels.get(key(it.url))!, judge: votes * 2 > repeat }
  })
  const c = confusion(rows)
  return {
    at: deps.now.toISOString(),
    model: MODEL,
    n: rows.length,
    unlabeled: deps.sample.items.length - items.length,
    runs: repeat,
    confusion: c,
    agreement: agreement(c),
    kappa: cohensKappa(c),
    ci: wilson(c.tp + c.tn, rows.length),
    disagreements: rows.filter((r) => r.human !== r.judge),
  }
}

const pct = (x: number) => `${(x * 100).toFixed(1)} %`
const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')

export function renderEvalMarkdown(r: EvalResult): string {
  const c = r.confusion
  const lines = [
    '## Eval del juez del radar: acuerdo con la persona', '',
    `Modelo \`${r.model}\` · ${r.at.slice(0, 10)} · n = ${r.n}${r.unlabeled ? ` (${r.unlabeled} sin etiqueta)` : ''} · corridas: ${r.runs}`, '',
    `- **Acuerdo:** ${pct(r.agreement)} (IC 95 %: ${pct(r.ci.low)} – ${pct(r.ci.high)})`,
    `- **Kappa de Cohen:** ${r.kappa === null ? 'n/d' : r.kappa.toFixed(2)}`, '',
    '| | Juez: entra | Juez: no entra |', '|---|---|---|',
    `| **Persona: entra** | ${c.tp} | ${c.fn} |`,
    `| **Persona: no entra** | ${c.fp} | ${c.tn} |`, '',
  ]
  if (r.disagreements.length) {
    lines.push('### Desacuerdos', '', '| Ítem | Persona | Juez |', '|---|---|---|')
    for (const d of r.disagreements) lines.push(`| ${cell(d.title)} | ${d.human ? 'entra' : 'no entra'} | ${d.judge ? 'entra' : 'no entra'} |`)
    lines.push('')
  }
  lines.push(`Con n = ${r.n} el intervalo es ancho: el número sirve para comparar versiones del juez, no como precisión fina.`)
  return lines.join('\n')
}
