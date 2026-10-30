import { useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import { AccountMenu } from '../components/AccountMenu'
import { api, type AnalyticsDashboard } from '../lib/api'
import styles from './Admin.module.css'

const sourceLabel = (source: string) => ({
  hero: 'Botón principal',
  header: 'Encabezado',
  'cta-band': 'Llamado a la acción',
  'floating-whatsapp': 'WhatsApp flotante',
  facebook: 'Facebook',
  instagram: 'Instagram',
  'nav-escuelas': 'Menú · Escuelas',
  'nav-oikka': 'Menú · OIKKA',
  'nav-linaje': 'Menú · Linaje',
  'nav-noticias': 'Menú · Noticias',
  'nav-eventos': 'Menú · Eventos',
  'nav-videos': 'Menú · Videos',
  'nav-historia-y-biografias': 'Menú · Historia y biografías',
  'nav-galeria': 'Menú · Galería',
  'nav-contacto': 'Menú · Contacto',
  'nav-escuela': 'Menú · Escuela',
  'nav-mision': 'Menú · Misión',
  'nav-equipo': 'Menú · Equipo',
  'nav-programas': 'Menú · Programas',
  'nav-sedes': 'Menú · Sedes',
}[source] ?? source.replaceAll('-', ' '))

export function AdminStatsPage() {
  const { user, loading } = useAuth()
  const [days, setDays] = useState<7 | 30>(30)
  const [stats, setStats] = useState<AnalyticsDashboard | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (loading || !user) return
    let alive = true
    const refresh = async () => {
      try {
        const result = await api.getAnalytics(days)
        if (alive) { setStats(result); setError('') }
      } catch (err) {
        if (alive) setError(err instanceof Error ? err.message : 'No se pudieron cargar las estadísticas')
      }
    }
    void refresh()
    const timer = window.setInterval(() => void refresh(), 30_000)
    return () => { alive = false; window.clearInterval(timer) }
  }, [days, loading, user])

  if (loading) return <div className={styles.page}><p className={styles.help}>Cargando…</p></div>
  if (!user) return <Navigate to="/admin" replace />

  const totalClicks = (stats?.totals.trialClicks ?? 0) + (stats?.totals.socialClicks ?? 0) + (stats?.totals.navClicks ?? 0)
  const clicksPerHundredViews = stats?.totals.pageViews ? (totalClicks / stats.totals.pageViews) * 100 : 0
  const maxDaily = Math.max(1, ...(stats?.byDay.map((item) => item.pageViews) ?? [1]))

  return (
    <div className={styles.page}>
      <div className={styles.shell}>
        <header className={styles.topbar}>
          <div>
            <p className={styles.eyebrow}>Panel</p>
            <h1 className={styles.title}>Estadísticas</h1>
            <p className={styles.help}>{user.name ? `${user.name} · ` : ''}{user.email}</p>
          </div>
          <div className={styles.topActions}>
            <AccountMenu />
            <Link className={styles.back} to="/">Ver sitio</Link>
          </div>
        </header>

        <section className={styles.panelWide} aria-labelledby="stats-title">
          <div className={styles.statsHeading}>
            <div>
              <h2 className={styles.sectionTitle} id="stats-title">Actividad del sitio</h2>
              <p className={styles.help}>Conteos agregados de visitantes que aceptaron analítica. Sin datos de identificación.</p>
            </div>
            <div className={styles.rangeButtons} aria-label="Periodo">
              {([7, 30] as const).map((option) => (
                <button key={option} type="button" className={days === option ? styles.rangeActive : styles.rangeButton} onClick={() => setDays(option)}>
                  {option} días
                </button>
              ))}
            </div>
          </div>

          {error && <p className={styles.error} role="alert">{error}</p>}
          {!stats && !error && <p className={styles.help}>Cargando estadísticas…</p>}
          {stats && <>
            <div className={styles.kpiGrid}>
              <article className={styles.kpi}><span>Visitas a páginas</span><strong>{stats.totals.pageViews}</strong><small>En los últimos {days} días</small></article>
              <article className={styles.kpi}><span>Clics en clase de prueba</span><strong>{stats.totals.trialClicks}</strong><small>Botones de contacto</small></article>
              <article className={styles.kpi}><span>Clics en redes</span><strong>{stats.totals.socialClicks}</strong><small>Facebook e Instagram</small></article>
              <article className={styles.kpi}><span>Clics de navegación</span><strong>{stats.totals.navClicks}</strong><small>Enlaces del menú principal</small></article>
              <article className={styles.kpi}><span>Acciones por 100 vistas</span><strong>{clicksPerHundredViews.toFixed(1)}</strong><small>Clics de acción / vistas de página</small></article>
            </div>

            <div className={styles.statsColumns}>
              <section className={styles.statsSection}>
                <h3 className={styles.statsTitle}>País y región aproximados</h3>
                {stats.byLocation.length === 0 ? <p className={styles.help}>Aún no hay ubicaciones disponibles. Cloudflare debe enviar los encabezados de país y región.</p> :
                  <ul className={styles.statsList}>{stats.byLocation.slice(0, 12).map((item) => {
                    const countryName = new Intl.DisplayNames(['es'], { type: 'region' }).of(item.country) ?? item.country
                    return <li className={styles.statsRow} key={`${item.country}-${item.region}`}><span>{item.region ? `${item.region} · ` : ''}{countryName}</span><strong>{item.count}</strong></li>
                  })}</ul>}
              </section>
              <section className={styles.statsSection}>
                <h3 className={styles.statsTitle}>Dónde hicieron clic</h3>
                {stats.bySource.length === 0 ? <p className={styles.help}>Aún no hay clics registrados con consentimiento.</p> :
                  <ul className={styles.statsList}>{stats.bySource.map((item) => (
                    <li className={styles.statsRow} key={`${item.type}-${item.source}`}>
                      <span>{item.type === 'social_click' ? 'Red social · ' : item.type === 'trial_click' ? 'Clase de prueba · ' : ''}{sourceLabel(item.source)}</span>
                      <strong>{item.count}</strong>
                    </li>
                  ))}</ul>}
              </section>
              <section className={styles.statsSection}>
                <h3 className={styles.statsTitle}>Páginas más visitadas</h3>
                {stats.byPage.length === 0 ? <p className={styles.help}>Aún no hay visitas registradas con consentimiento.</p> :
                  <ul className={styles.statsList}>{stats.byPage.slice(0, 8).map((item) => (
                    <li className={styles.statsRow} key={item.path}><span>{item.path}</span><strong>{item.count}</strong></li>
                  ))}</ul>}
              </section>
            </div>

            <section className={styles.statsSection}>
              <h3 className={styles.statsTitle}>Visitas por día</h3>
              <div className={styles.dayChart} role="img" aria-label={`Visitas diarias durante ${days} días`}>
                {stats.byDay.slice(-14).map((item) => (
                  <div className={styles.dayColumn} key={item.day} title={`${item.day}: ${item.pageViews} visitas, ${item.clicks} clics`}>
                    <div className={styles.dayBarTrack}><div className={styles.dayBar} style={{ height: `${Math.max(item.pageViews ? 4 : 0, (item.pageViews / maxDaily) * 100)}%` }} /></div>
                    <small>{item.day.slice(5)}</small>
                  </div>
                ))}
              </div>
            </section>
          </>}
        </section>
      </div>
    </div>
  )
}
