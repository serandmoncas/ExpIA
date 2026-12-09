import Link from 'next/link'
import { getCatalog } from '@/lib/content/load'
import { MIN_HISTORY_WEEKS, formatWeek, reportsWithTrabajo } from '@/lib/radar'
import { TrabajoSeries } from '@/components/trabajo-series'

export const metadata = { title: 'El trabajo con IA' }

export default function TrabajoPage() {
  const reports = reportsWithTrabajo(getCatalog().reports)
  const latest = reports[0]
  const conteos = latest?.trabajo?.conteos
  return (
    <div className="max-w-3xl space-y-6">
      <header className="space-y-2">
        <Link href="/radar" className="text-sm text-muted-foreground hover:underline">← Radar</Link>
        <h1 className="text-2xl font-bold">El trabajo con IA</h1>
        <p className="text-muted-foreground">Qué dicen, semana a semana, quienes construyen con IA sobre cómo cambia el trabajo.</p>
        <p data-testid="trabajo-aviso" className="text-sm text-muted-foreground">
          {latest ? `Mide la conversación en ${latest.sourcesChecked} fuentes del radar, no el mercado laboral.` : 'Mide la conversación en las fuentes del radar, no el mercado laboral.'}
        </p>
      </header>
      {!latest || !conteos ? (
        <p className="text-muted-foreground">Aún no hay semanas con sección de trabajo.</p>
      ) : (
        <>
          {conteos.history < MIN_HISTORY_WEEKS && (
            <p data-testid="trabajo-history" className="text-sm text-muted-foreground">Acumulando historial ({conteos.history} de {MIN_HISTORY_WEEKS} semanas)</p>
          )}
          <TrabajoSeries conteos={conteos} />
          <section className="space-y-3">
            <h2 className="text-xl font-semibold">Lo que mostró cada semana</h2>
            <ul className="space-y-3">
              {reports.map((r) => (
                <li key={r.week} data-testid="trabajo-semana" className="rounded-lg border p-4">
                  <Link href={`/radar/${r.week}#trabajo`} className="font-semibold hover:underline">Semana del {formatWeek(r.week)}</Link>
                  <p className="mt-1 text-sm text-muted-foreground">{r.trabajo!.lectura}</p>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
