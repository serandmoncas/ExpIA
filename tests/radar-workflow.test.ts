import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import { load } from 'js-yaml'

type Step = { name?: string; run?: string; shell?: string }
const workflow = load(fs.readFileSync('.github/workflows/radar.yml', 'utf8')) as { jobs: { radar: { steps: Step[] } } }
const steps = workflow.jobs.radar.steps

describe('workflow del radar', () => {
  it('el paso de pruebas falla cuando npm test falla aunque pase por tee', () => {
    const tests = steps.find((s) => s.name === 'Pruebas')!
    // Sin shell explícito, Actions usa `bash -e` sin pipefail y `| tee` oculta el fallo
    expect(tests.shell === 'bash' || /set -o pipefail/.test(tests.run ?? '')).toBe(true)
  })
})

describe('workflow diario del radar', () => {
  const daily = load(fs.readFileSync('.github/workflows/radar-diario.yml', 'utf8')) as {
    on: { schedule: { cron: string }[]; workflow_dispatch: unknown }
    jobs: Record<string, { steps: (Step & { with?: Record<string, string> })[] }>
  }
  const dailySteps = Object.values(daily.jobs)[0].steps

  it('el workflow diario corre todos los días y empuja solo a datos/radar', () => {
    expect(daily.on.schedule.map((s) => s.cron)).toEqual(['0 12 * * *'])
    expect('workflow_dispatch' in daily.on).toBe(true)
    const checkout = dailySteps.find((s) => s.with?.ref === 'datos/radar')!
    expect(checkout.with!.path).toBe('.radar-datos')
    const push = dailySteps.find((s) => /git push/.test(s.run ?? ''))!
    expect(push.run).toContain('datos/radar')
    expect(push.run).not.toMatch(/push[^\n]*\bmain\b/)
  })

  it('vercel.json desactiva el despliegue de datos/radar', () => {
    const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'))
    expect(vercel.git.deploymentEnabled['datos/radar']).toBe(false)
  })
})
