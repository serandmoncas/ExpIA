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

describe('workflow de la eval del juez', () => {
  type EvalStep = Step & { env?: Record<string, string>; uses?: string }
  const wf = load(fs.readFileSync('.github/workflows/radar-eval.yml', 'utf8')) as {
    on: { pull_request: { paths: string[] }; workflow_dispatch: unknown }
    jobs: Record<string, { steps: EvalStep[] }>
  }
  const evalSteps = Object.values(wf.jobs)[0].steps

  it('corre solo cuando cambian el juez, el pipeline, la validación o los datos de la eval, y a mano', () => {
    expect([...wf.on.pull_request.paths].sort()).toEqual(['evals/radar/**', 'scripts/radar/judge.ts', 'scripts/radar/pipeline.ts', 'scripts/radar/validate.ts'])
    expect('workflow_dispatch' in wf.on).toBe(true)
  })

  it('ejecuta npm run radar:eval con la llave de Anthropic', () => {
    const step = evalSteps.find((s) => s.run === 'npm run radar:eval')!
    expect(step).toBeTruthy()
    expect(step.env?.ANTHROPIC_API_KEY).toBe('${{ secrets.ANTHROPIC_API_KEY }}')
  })

  it('no empuja ramas ni fuerza nada', () => {
    for (const s of evalSteps) {
      expect(s.run ?? '').not.toMatch(/git push|--force/)
    }
  })
})

describe('workflow semanal: guardar la corrida del juez', () => {
  it('después de ejecutar el radar guarda judge-runs en datos/radar con rebase antes del push', () => {
    const all = steps as (Step & { if?: string; 'working-directory'?: string })[]
    const run = all.findIndex((s) => s.name === 'Ejecutar el radar')
    const save = all.findIndex((s) => s.name === 'Guardar la corrida del juez')
    expect(save).toBeGreaterThan(run)
    const step = all[save]
    expect(step.if).toContain("steps.rama.outputs.existe == 'true'")
    expect(step['working-directory']).toBe('.radar-datos')
    const body = step.run ?? ''
    expect(body).toContain('git pull --rebase origin datos/radar')
    expect(body.indexOf('git pull --rebase origin datos/radar')).toBeLessThan(body.indexOf('git push origin HEAD:datos/radar'))
  })

  it('un fallo al guardar la corrida no impide abrir el PR semanal', () => {
    const step = (steps as (Step & { 'continue-on-error'?: boolean })[]).find((s) => s.name === 'Guardar la corrida del juez')!
    expect(step['continue-on-error']).toBe(true)
  })
})
