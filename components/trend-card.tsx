import Link from 'next/link'
import { LABELS } from '@/lib/content/enums'
import type { TrendEntry } from '@/lib/content/schema'
import { sparkline } from '@/lib/radar'
import { Badge } from '@/components/ui/badge'

export function TrendCard({ trend, topicTitles, pathTitles, videoOwners = {} }: {
  trend: TrendEntry
  topicTitles: Record<string, string>
  pathTitles: Record<string, string>
  /** URL del video → nombre del referente, solo cuando se conoce */
  videoOwners?: Record<string, string>
}) {
  const { learn } = trend
  const hasLearn = Boolean(learn.node) || learn.videos.length > 0 || Boolean(learn.path)
  return (
    <article data-testid="trend-card" className="space-y-2 rounded-lg border p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold">{trend.label}</h3>
        <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {trend.eje && <span>{LABELS[trend.eje]}</span>}
          <Badge variant="secondary">{LABELS[trend.kind]}</Badge>
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        en {trend.creators} {trend.creators === 1 ? 'creador' : 'creadores'} ·{' '}
        <span aria-label={`Menciones en 8 semanas: ${trend.mentions.join(', ')}`} role="img" className="font-mono">{sparkline(trend.mentions)}</span>
      </p>
      <p className="text-sm">{trend.summary}</p>
      {hasLearn && (
        <p data-testid="trend-learn" className="text-sm">
          <span className="font-medium">Para aprender →</span>{' '}
          {learn.node && <Link href={`/node/${learn.node}`} className="underline underline-offset-4">ficha: {topicTitles[learn.node] ?? learn.node}</Link>}
          {learn.videos.map((url) => (
            <span key={url}>{' · '}<a href={url} target="_blank" rel="noreferrer" className="underline underline-offset-4">▶ {videoOwners[url] ?? 'Ver video'}</a></span>
          ))}
          {learn.path && <span>{' · '}<Link href={`/paths/${learn.path}`} className="underline underline-offset-4">ruta: {pathTitles[learn.path] ?? learn.path}</Link></span>}
        </p>
      )}
    </article>
  )
}
