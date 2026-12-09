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

describe('workflow semanal con archivo', () => {
  it('el radar semanal monta datos/radar y pasa --archive', () => {
    const full = steps as (Step & { id?: string; if?: string; with?: Record<string, string> })[]
    const check = full.findIndex((s) => /git ls-remote --exit-code --heads origin datos\/radar/.test(s.run ?? ''))
    const checkout = full.findIndex((s) => s.with?.ref === 'datos/radar')
    const run = full.findIndex((s) => s.name === 'Ejecutar el radar')
    expect(check).toBeGreaterThan(-1)
    expect(checkout).toBeGreaterThan(check)
    expect(run).toBeGreaterThan(checkout)
    expect(full[checkout].with!.path).toBe('.radar-datos')
    expect(full[checkout].if).toContain(`steps.${full[check].id}.outputs.existe == 'true'`)
    expect(full[run].run).toBe('npx tsx scripts/radar/run.ts --archive .radar-datos')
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

  it('el workflow escribe vercel.json en la rama de datos, hace rebase y comparte grupo con el semanal', () => {
    const save = dailySteps.find((s) => /git push/.test(s.run ?? '')) as Step & { 'working-directory'?: string }
    expect(save['working-directory']).toBe('.radar-datos')
    expect(save.run).toMatch(/\{"git":\{"deploymentEnabled":false\}\}' > vercel\.json/)
    expect(save.run).toContain('git pull --rebase origin datos/radar')
    const weekly = load(fs.readFileSync('.github/workflows/radar.yml', 'utf8')) as { concurrency: { group: string; 'cancel-in-progress': boolean } }
    const dailyConc = (daily as unknown as { concurrency: { group: string; 'cancel-in-progress': boolean } }).concurrency
    expect(dailyConc.group).toBe(weekly.concurrency.group)
    expect(dailyConc['cancel-in-progress']).toBe(false)
  })

  it('si el etiquetado falla, igual guarda lo escrito: el push corre con always() solo si run-daily llegó a escribir', () => {
    const all = dailySteps as (Step & { id?: string; if?: string })[]
    const run = all.find((s) => /run-daily\.ts/.test(s.run ?? ''))!
    const save = all.find((s) => /git push/.test(s.run ?? ''))!
    expect(run.id).toBeTruthy()
    expect(save.if).toContain('always()')
    expect(save.if).toContain(`steps.${run.id}.outputs.escrito == 'true'`)
  })

  it('vercel.json desactiva el despliegue de datos/radar', () => {
    const vercel = JSON.parse(fs.readFileSync('vercel.json', 'utf8'))
    expect(vercel.git.deploymentEnabled['datos/radar']).toBe(false)
  })
})

describe('workflow de backfill de trabajo', () => {
  const backfill = load(fs.readFileSync('.github/workflows/radar-backfill-trabajo.yml', 'utf8')) as {
    on: Record<string, unknown>
    concurrency: { group: string; 'cancel-in-progress': boolean }
    jobs: Record<string, { steps: (Step & { with?: Record<string, string>; env?: Record<string, string> })[] }>
  }
  const bSteps = Object.values(backfill.jobs)[0].steps

  it('el backfill es manual y empuja solo a datos/radar', () => {
    expect('workflow_dispatch' in backfill.on).toBe(true)
    expect('schedule' in backfill.on).toBe(false)
    expect(backfill.concurrency.group).toBe('radar')
    const run = bSteps.find((s) => /backfill-trabajo\.ts/.test(s.run ?? ''))!
    expect(run.run).toContain('npx tsx scripts/radar/backfill-trabajo.ts --archive .radar-datos')
    expect(run.env!.ANTHROPIC_API_KEY).toContain('secrets.ANTHROPIC_API_KEY')
    const push = bSteps.find((s) => /git push/.test(s.run ?? ''))!
    expect(push.run).toContain('git push origin HEAD:datos/radar')
    expect(push.run).toContain('git pull --rebase origin datos/radar')
    expect(push.run).not.toMatch(/push[^\n]*\bmain\b/)
  })
})
