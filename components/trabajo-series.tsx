import { TRABAJO_INFO, TRABAJO_SUBTEMAS } from '@/lib/content/enums'
import type { TrabajoSection } from '@/lib/content/schema'
import { sparkline } from '@/lib/radar'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

export function TrabajoSeries({ conteos }: { conteos: TrabajoSection['conteos'] }) {
  const rows = [...TRABAJO_SUBTEMAS].sort((a, b) => conteos.subtemas[b].piezas[7] - conteos.subtemas[a].piezas[7])
  return (
    <ul data-testid="trabajo-series" className="space-y-2">
      {rows.map((k) => {
        const { piezas, fuentes } = conteos.subtemas[k]
        return (
          <li key={k} data-testid="trabajo-fila" className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
            <span className="w-56 font-medium">{TRABAJO_INFO[k].label}</span>
            <span aria-label={`Piezas en 8 semanas: ${piezas.join(', ')}`} role="img" className="font-mono">{sparkline(piezas)}</span>
            <span className="text-xs text-muted-foreground">{plural(piezas[7], 'pieza', 'piezas')} · {plural(fuentes[7], 'fuente', 'fuentes')} esta semana</span>
          </li>
        )
      })}
    </ul>
  )
}
