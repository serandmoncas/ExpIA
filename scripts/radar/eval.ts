import fs from 'node:fs'
import path from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { loadCatalog } from '@/lib/content/load'
import { loadGolden } from './eval-golden'
import { runEval, renderEvalMarkdown } from './eval-run'
import type { EvalSample } from './eval-sample'

const DIR = path.join('evals', 'radar')

async function main() {
  const args = process.argv.slice(2)
  const r = args.indexOf('--repeat')
  const repeat = r >= 0 ? Number(args[r + 1]) : 1
  if (!Number.isInteger(repeat) || repeat < 1) {
    console.error('Uso: npm run radar:eval [-- --repeat N], con N entero mayor o igual a 1')
    process.exit(1)
  }
  const sample = JSON.parse(fs.readFileSync(path.join(DIR, 'sample.json'), 'utf8')) as EvalSample
  // Valida el golden set antes de exigir la llave: un error de datos no debería costar una llamada
  const golden = loadGolden(path.join(DIR, 'golden.json'), sample)

  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Falta ANTHROPIC_API_KEY. En GitHub: Settings › Secrets and variables › Actions › New repository secret.')
    process.exit(1)
  }

  const now = new Date()
  const result = await runEval({ client: new Anthropic(), catalog: loadCatalog(path.join(process.cwd(), 'content')), sample, golden, now, repeat })
  const md = renderEvalMarkdown(result)
  const out = path.join(DIR, 'results', `${now.toISOString().slice(0, 10)}.json`)
  fs.mkdirSync(path.dirname(out), { recursive: true })
  fs.writeFileSync(out, JSON.stringify(result, null, 2) + '\n')
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n')
  console.log(md)
  console.log(`\nResultado en ${out}`)
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e)
  process.exit(1)
})
