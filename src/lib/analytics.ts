/**
 * Analítica agregada: solo registra eventos cuando la persona acepta analítica.
 * No se envían identificadores ni parámetros de URL.
 */
import { getCookieConsent, onCookieConsent } from './consent'
import { api } from './api'

const STORAGE_KEY = '__site_analytics_debug_v2'
type EventType = 'page_view' | 'trial_click' | 'social_click' | 'nav_click'
type Counters = { pageViews: number; trialClassClicks: number; lastPageViewAt: string | null; lastTrialClickAt: string | null }

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
    __siteStats?: () => Counters
  }
}

function readCounters(): Counters {
  const empty = { pageViews: 0, trialClassClicks: 0, lastPageViewAt: null, lastTrialClickAt: null }
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? { ...empty, ...JSON.parse(raw) } : empty
  } catch {
    return empty
  }
}

function writeCounters(next: Counters) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)) } catch { /* private mode */ }
}

function measurementId() {
  const id = import.meta.env.VITE_GA_MEASUREMENT_ID
  return typeof id === 'string' && id.startsWith('G-') ? id : undefined
}

function analyticsAllowed() {
  return getCookieConsent()?.analytics === true
}

let gaReady = false
export function initAnalytics() {
  if (typeof window === 'undefined' || gaReady || !analyticsAllowed()) return
  const id = measurementId()
  if (!id) return
  const script = document.createElement('script')
  script.async = true
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`
  document.head.appendChild(script)
  window.dataLayer = window.dataLayer || []
  window.gtag = (...args: unknown[]) => { window.dataLayer?.push(args) }
  window.gtag('js', new Date())
  window.gtag('config', id, { send_page_view: false })
  gaReady = true
}

function sendGa(event: string, params?: Record<string, string | number>) {
  if (!analyticsAllowed() || !gaReady || typeof window.gtag !== 'function') return
  window.gtag('event', event, params)
}

function sendEvent(type: EventType, path: string, source: string) {
  if (!analyticsAllowed()) return
  initAnalytics()
  void api.trackAnalyticsEvent({ type, path, source }).catch(() => undefined)
  if (type === 'page_view') sendGa('page_view', { page_path: path })
  if (type === 'trial_click') sendGa('trial_class_click', { source, page_path: path })
  if (type === 'social_click') sendGa('social_click', { source, page_path: path })
  if (type === 'nav_click') sendGa('navigation_click', { source, page_path: path })
}

export function trackPageView(path = window.location.pathname + window.location.hash) {
  if (!analyticsAllowed()) return
  const safePath = path.split('?')[0].slice(0, 120)
  const next = readCounters()
  next.pageViews += 1
  next.lastPageViewAt = new Date().toISOString()
  writeCounters(next)
  sendEvent('page_view', safePath, 'page')
}

export function trackTrialClassClick(source: string) {
  if (!analyticsAllowed()) return
  const next = readCounters()
  next.trialClassClicks += 1
  next.lastTrialClickAt = new Date().toISOString()
  writeCounters(next)
  sendEvent('trial_click', window.location.pathname, source)
}

export function trackSocialClick(network: 'facebook' | 'instagram') {
  sendEvent('social_click', window.location.pathname, network)
}

export function trackNavigationClick(label: string) {
  const slug = label.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50)
  if (slug) sendEvent('nav_click', window.location.pathname, `nav-${slug}`)
}

export function getAnalyticsSnapshot(): Counters {
  return readCounters()
}

export function exposeAnalyticsDebug() {
  if (typeof window !== 'undefined') window.__siteStats = getAnalyticsSnapshot
}

export function bindAnalyticsToConsent() {
  onCookieConsent((consent) => {
    if (consent.analytics) trackPageView()
  })
}
