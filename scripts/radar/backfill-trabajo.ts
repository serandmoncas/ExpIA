import path from 'node:path'
import Anthropic from '@anthropic-ai/sdk'
import { loadCatalog } from '@/lib/content/load'
import type { JudgeClient } from './judge'
import { readArchiveByDay, writeDay, type ArchivedItem } from './archive'
import { needsTagging, tagItems } from './tag'

export interface BackfillDeps {
  archiveDir: string
  contentDir: string
  client: JudgeClient
  now: Date
  log?: (m: string) => void
}

/** Etiqueta de una vez todo el archivo (incluida seed.json) al que le falte trabajo. */
export async function backfillTrabajo(deps: BackfillDeps): Promise<{ tagged: number; pending: number }> {
  const log = deps.log ?? (() => {})
  const nodeIds = loadCatalog(deps.contentDir).nodes.map((n) => n.id)
  let tagged = 0
  let pending = 0
  for (const [day, items] of readArchiveByDay(deps.archiveDir)) {
    const todo = items.filter(needsTagging)
    if (!todo.length) continue
    const result = await tagItems(deps.client, todo, nodeIds, deps.now)
    const changed: ArchivedItem[] = result.filter((i) => !needsTagging(i))
    tagged += changed.length
    pending += result.length - changed.length
    // solo se reescriben los que cambiaron: el resto del día queda como estaba
    if (changed.length) writeDay(deps.archiveDir, day, changed)
    log(`${day}: ${changed.length}/${todo.length} etiquetados`)
  }
  log(`${tagged} etiquetados, ${pending} siguen pendientes`)
  return { tagged, pending }
}

async function main() {
  const args = process.argv.slice(2)
  const i = args.indexOf('--archive')
  const archive = i >= 0 ? args[i + 1] : undefined
  if (!archive) {
    console.error('Uso: backfill-trabajo.ts --archive <directorio del archivo de datos/radar>')
    process.exit(1)
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error('Falta ANTHROPIC_API_KEY. En GitHub: Settings › Secrets and variables › Actions › New repository secret.')
    process.exit(1)
  }
  const result = await backfillTrabajo({
    archiveDir: path.resolve(archive),
    contentDir: path.join(process.cwd(), 'content'),
    client: new Anthropic(),
    now: new Date(),
    log: (m) => console.log(m),
  })
  console.log(JSON.stringify(result))
  if (result.pending > 0) {
    console.error(`${result.pending} ítems siguen sin trabajo: vuelve a lanzar el workflow para reintentar.`)
    process.exitCode = 1
  }
}

// solo corre como script, no al importarlo en las pruebas
if (process.argv[1] && path.basename(process.argv[1]) === 'backfill-trabajo.ts') {
  main().catch((e) => {
    console.error(e)
    process.exit(1)
  })
}
