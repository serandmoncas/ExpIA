import { TRABAJO_INFO } from '@/lib/content/enums'
import type { TrabajoSection } from '@/lib/content/schema'
import { Badge } from '@/components/ui/badge'
import { trabajoHistoryNote } from '@/lib/radar'
import { TrabajoSeries } from '@/components/trabajo-series'

export function TrabajoReportSection({ trabajo, sourceName }: { trabajo: TrabajoSection; sourceName: (id: string) => string }) {
  const nota = trabajoHistoryNote(trabajo.conteos.history)
  return (
    <section id="trabajo" className="space-y-3">
      <h2 className="text-xl font-semibold">El trabajo con IA</h2>
      <p className="text-sm">{trabajo.lectura}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {trabajo.items.map((i) => (
          <article key={i.url} data-testid="trabajo-item" className="space-y-2 rounded-lg border p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">
                <a href={i.url} target="_blank" rel="noreferrer" className="underline-offset-4 hover:underline">{i.title}</a>
              </h3>
              <Badge variant="secondary">{TRABAJO_INFO[i.subtema].label}</Badge>
            </div>
            <p className="text-xs text-muted-foreground">{sourceName(i.source)} · {i.publishedAt}</p>
            <p className="text-sm">{i.summary}</p>
          </article>
        ))}
      </div>
      {nota && <p data-testid="trabajo-history" className="text-sm text-muted-foreground">{nota}</p>}
      <TrabajoSeries conteos={trabajo.conteos} />
    </section>
  )
}
