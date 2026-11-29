import fs from 'node:fs'
import path from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { runDaily, taggingFailed } from './daily'

async function main() {
  const args = process.argv.slice(2)
  const i = args.indexOf('--archive')
  const archive = i >= 0 ? args[i + 1] : undefined
  if (!archive) {
    console.error('Uso: run-daily.ts --archive <directorio del archivo de datos/radar>')
    process.exit(1)
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Falta ANTHROPIC_API_KEY. En GitHub: Settings › Secrets and variables › Actions › New repository secret.')
    process.exit(1)
  }
  const result = await runDaily({
    contentDir: path.join(process.cwd(), 'content'),
    archiveDir: path.resolve(archive),
    now: new Date(),
    fetch,
    client: new Anthropic(),
    githubToken: process.env.GITHUB_TOKEN,
    log: (m) => console.log(m),
  })
  if (result.failures.length) console.warn(`Fuentes con error:\n- ${result.failures.join('\n- ')}`)
  console.log(JSON.stringify({ day: result.day, added: result.added, tagged: result.tagged, retagged: result.retagged, untagged: result.untagged }))
  // El archivo ya está escrito: el workflow lo guarda aunque este paso falle
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'escrito=true\n')
  if (taggingFailed(result)) {
    console.error(`Ningún ítem quedó etiquetado (${result.untagged} pendientes). Revisa ANTHROPIC_API_KEY y el estado de la API; los ítems se guardaron sin etiquetas y se reintentarán en la próxima ejecución.`)
    process.exitCode = 1
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
