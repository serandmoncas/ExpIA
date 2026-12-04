/** Positivo = "entra al radar". fp: el juez lo eligió y la persona dijo que no. */
export interface Confusion { tp: number; fp: number; fn: number; tn: number }

export function confusion(pairs: { human: boolean; judge: boolean }[]): Confusion {
  const c: Confusion = { tp: 0, fp: 0, fn: 0, tn: 0 }
  for (const { human, judge } of pairs) {
    if (human && judge) c.tp++
    else if (!human && judge) c.fp++
    else if (human && !judge) c.fn++
    else c.tn++
  }
  return c
}

const total = (c: Confusion) => c.tp + c.fp + c.fn + c.tn

export function agreement(c: Confusion): number {
  const n = total(c)
  return n === 0 ? 0 : (c.tp + c.tn) / n
}

/** Kappa de Cohen; null si el acuerdo esperado por azar es 1 (todas las respuestas iguales en ambos lados). */
export function cohensKappa(c: Confusion): number | null {
  const n = total(c)
  if (n === 0) return null
  const humanYes = (c.tp + c.fn) / n
  const judgeYes = (c.tp + c.fp) / n
  const expected = humanYes * judgeYes + (1 - humanYes) * (1 - judgeYes)
  if (expected === 1) return null
  return (agreement(c) - expected) / (1 - expected)
}

/** Intervalo de Wilson para una proporción; z = 1.96 da el 95 %. */
export function wilson(successes: number, n: number, z = 1.96): { low: number; high: number } {
  if (n === 0) return { low: 0, high: 1 }
  const p = successes / n
  const z2 = z * z
  const denom = 1 + z2 / n
  const center = (p + z2 / (2 * n)) / denom
  const margin = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom
  return { low: Math.max(0, center - margin), high: Math.min(1, center + margin) }
}
