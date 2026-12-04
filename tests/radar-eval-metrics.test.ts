import { describe, it, expect } from 'vitest'
import { confusion, agreement, cohensKappa, wilson } from '@/scripts/radar/eval-metrics'

describe('métricas de acuerdo', () => {
  it('confusion cuenta cada combinación persona/juez', () => {
    expect(confusion([
      { human: true, judge: true },
      { human: false, judge: true },
      { human: true, judge: false },
      { human: false, judge: false },
    ])).toEqual({ tp: 1, fp: 1, fn: 1, tn: 1 })
  })

  it('agreement es la proporción de coincidencias', () => {
    expect(agreement({ tp: 8, fp: 2, fn: 3, tn: 17 })).toBeCloseTo(25 / 30, 10)
  })

  it('cohensKappa descuenta el acuerdo por azar', () => {
    expect(cohensKappa({ tp: 8, fp: 2, fn: 3, tn: 17 })).toBeCloseTo(0.6341, 3)
  })

  it('cohensKappa es null cuando el acuerdo esperado es 1', () => {
    expect(cohensKappa({ tp: 30, fp: 0, fn: 0, tn: 0 })).toBeNull()
  })

  it('wilson da el intervalo del 95 %', () => {
    const ci = wilson(25, 30)
    expect(ci.low).toBeCloseTo(0.664, 3)
    expect(ci.high).toBeCloseTo(0.927, 3)
  })

  it('wilson sin datos devuelve el intervalo completo', () => {
    expect(wilson(0, 0)).toEqual({ low: 0, high: 1 })
  })
})
