import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { bindAnalyticsToConsent, trackPageView } from '../lib/analytics'

export function AnalyticsTracker() {
  const location = useLocation()
  useEffect(() => {
    if (!location.pathname.startsWith('/admin')) trackPageView(location.pathname + location.hash)
  }, [location.pathname, location.hash])
  useEffect(() => bindAnalyticsToConsent(), [])
  return null
}
