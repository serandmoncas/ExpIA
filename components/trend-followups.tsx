import type { FollowUp } from '@/lib/content/schema'
import { formatWeek, sparkline, weeksSince } from '@/lib/radar'

export function TrendFollowups({ week, continuing, cooled }: { week: string; continuing: FollowUp[]; cooled: FollowUp[] }) {
  if (continuing.length === 0 && cooled.length === 0) return null
  return (
    <div data-testid="trend-followups" className="space-y-3 text-sm">
      {continuing.length > 0 && (
        <div>
          <h3 className="font-medium">Siguen subiendo</h3>
          <ul className="list-disc pl-5">
            {continuing.map((f) => (
              <li key={f.keys.join('|')}>
                {f.label} ({weeksSince(week, f.since)}.ª semana, {f.creators} {f.creators === 1 ? 'creador' : 'creadores'}{' '}
                <span aria-label={`Menciones en 8 semanas: ${f.mentions.join(', ')}`} role="img" className="font-mono">{sparkline(f.mentions)}</span>)
              </li>
            ))}
          </ul>
        </div>
      )}
      {cooled.length > 0 && (
        <div>
          <h3 className="font-medium">Se enfriaron</h3>
          <ul className="list-disc pl-5">
            {cooled.map((f) => <li key={f.keys.join('|')}>{f.label} (reportada el {formatWeek(f.since)})</li>)}
          </ul>
        </div>
      )}
    </div>
  )
}
