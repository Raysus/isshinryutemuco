import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import type { Express, Request, RequestHandler, Response } from 'express'
import { redisClient } from './redis-client.js'

type EventType = 'page_view' | 'trial_click' | 'social_click' | 'nav_click'
type AnalyticsRow = { day: string; type: EventType; path: string; source: string; country?: string; region?: string; count: number }

export type AnalyticsDashboard = {
  days: number
  totals: { pageViews: number; trialClicks: number; socialClicks: number; navClicks: number }
  bySource: { type: 'trial_click' | 'social_click' | 'nav_click'; source: string; count: number }[]
  byPage: { path: string; count: number }[]
  byLocation: { country: string; region: string; count: number }[]
  byDay: { day: string; pageViews: number; clicks: number }[]
}

const allowedTypes = new Set<EventType>(['page_view', 'trial_click', 'social_click', 'nav_click'])
const rate = new Map<string, { start: number; count: number }>()
const MAX_PER_MINUTE = 120
const RETENTION_DAYS = 90

function filePath(rootDir: string) {
  return path.join(rootDir, 'data', 'analytics.json')
}

function readFileRows(rootDir: string): AnalyticsRow[] {
  const filename = filePath(rootDir)
  if (!fs.existsSync(filename)) return []
  try {
    const rows = JSON.parse(fs.readFileSync(filename, 'utf8')) as AnalyticsRow[]
    return Array.isArray(rows) ? rows : []
  } catch {
    return []
  }
}

function writeFileRows(rootDir: string, rows: AnalyticsRow[]) {
  const filename = filePath(rootDir)
  const temp = `${filename}.tmp`
  fs.writeFileSync(temp, `${JSON.stringify(rows)}\n`, { encoding: 'utf8', mode: 0o600 })
  fs.renameSync(temp, filename)
}

function retentionFloor() {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - RETENTION_DAYS)
  return date.toISOString().slice(0, 10)
}

function isEventType(value: unknown): value is EventType {
  return typeof value === 'string' && allowedTypes.has(value as EventType)
}

function locationFromHeaders(req: Request) {
  const rawCountry = req.get('cf-ipcountry')?.trim().toUpperCase() ?? ''
  const country = /^[A-Z]{2}$/.test(rawCountry) && rawCountry !== 'XX' ? rawCountry : ''
  const rawRegion = req.get('cf-region')?.trim() ?? ''
  const rawRegionCode = req.get('cf-region-code')?.trim() ?? ''
  const region = (rawRegion || rawRegionCode).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80)
  return { country, region }
}

function limited(req: Request) {
  const now = Date.now()
  const key = req.ip || 'unknown'
  let entry = rate.get(key)
  if (!entry || now - entry.start >= 60_000) {
    entry = { start: now, count: 0 }
    rate.set(key, entry)
  }
  entry.count += 1
  if (rate.size > 10_000) {
    for (const [ip, item] of rate) if (now - item.start >= 60_000) rate.delete(ip)
  }
  return entry.count > MAX_PER_MINUTE
}

async function saveEvent(siteId: string, rootDir: string, row: AnalyticsRow) {
  if (redisClient) {
    const digest = createHash('sha256')
      .update(`${row.day}|${row.type}|${row.path}|${row.source}|${row.country ?? ''}|${row.region ?? ''}`)
      .digest('hex')
    const key = `${siteId}:analytics:${row.day}:${digest}`
    await redisClient
      .multi()
      .hSet(key, 'day', row.day)
      .hSet(key, 'type', row.type)
      .hSet(key, 'path', row.path)
      .hSet(key, 'source', row.source)
      .hSet(key, 'country', row.country ?? '')
      .hSet(key, 'region', row.region ?? '')
      .hIncrBy(key, 'count', 1)
      .expire(key, RETENTION_DAYS * 24 * 60 * 60)
      .exec()
    return
  }

  const rows = readFileRows(rootDir).filter((item) => item.day >= retentionFloor())
  const current = rows.find((item) => item.day === row.day && item.type === row.type && item.path === row.path && item.source === row.source && (item.country ?? '') === (row.country ?? '') && (item.region ?? '') === (row.region ?? ''))
  if (current) current.count += 1
  else rows.push(row)
  writeFileRows(rootDir, rows)
}

async function readRows(siteId: string, rootDir: string): Promise<AnalyticsRow[]> {
  if (!redisClient) return readFileRows(rootDir)
  const rows: AnalyticsRow[] = []
  for await (const keys of redisClient.scanIterator({ MATCH: `${siteId}:analytics:*`, COUNT: 100 })) {
    for (const key of keys) {
      const entry = await redisClient.hGetAll(key)
      const count = Number.parseInt(entry.count ?? '0', 10)
      if (!isEventType(entry.type) || !entry.day || !entry.path || !entry.source || !Number.isFinite(count)) continue
      rows.push({ day: entry.day, type: entry.type, path: entry.path, source: entry.source, country: entry.country || undefined, region: entry.region || undefined, count })
    }
  }
  return rows
}

function buildDashboard(rows: AnalyticsRow[], days: number): AnalyticsDashboard {
  const end = new Date()
  const start = new Date()
  start.setUTCDate(start.getUTCDate() - (days - 1))
  const from = start.toISOString().slice(0, 10)
  const to = end.toISOString().slice(0, 10)
  const selected = rows.filter((row) => row.day >= from && row.day <= to)
  const totals = { pageViews: 0, trialClicks: 0, socialClicks: 0, navClicks: 0 }
  const pages = new Map<string, number>()
  const sources = new Map<string, number>()
  const daily = new Map<string, { pageViews: number; clicks: number }>()
  const locations = new Map<string, number>()

  for (const row of selected) {
    if (row.type === 'page_view') {
      totals.pageViews += row.count
      pages.set(row.path, (pages.get(row.path) ?? 0) + row.count)
      if (row.country) {
        const key = `${row.country}|${row.region ?? ''}`
        locations.set(key, (locations.get(key) ?? 0) + row.count)
      }
    } else {
      if (row.type === 'trial_click') totals.trialClicks += row.count
      else if (row.type === 'social_click') totals.socialClicks += row.count
      else totals.navClicks += row.count
      const key = `${row.type}|${row.source}`
      sources.set(key, (sources.get(key) ?? 0) + row.count)
    }
    const day = daily.get(row.day) ?? { pageViews: 0, clicks: 0 }
    if (row.type === 'page_view') day.pageViews += row.count
    else day.clicks += row.count
    daily.set(row.day, day)
  }

  const byDay: AnalyticsDashboard['byDay'] = []
  for (let offset = 0; offset < days; offset += 1) {
    const day = new Date(start)
    day.setUTCDate(start.getUTCDate() + offset)
    const key = day.toISOString().slice(0, 10)
    byDay.push({ day: key, ...(daily.get(key) ?? { pageViews: 0, clicks: 0 }) })
  }

  return {
    days,
    totals,
    bySource: [...sources.entries()]
      .map(([key, count]) => {
        const [type, source] = key.split('|') as ['trial_click' | 'social_click' | 'nav_click', string]
        return { type, source, count }
      })
      .sort((a, b) => b.count - a.count),
    byPage: [...pages.entries()]
      .map(([page, count]) => ({ path: page, count }))
      .sort((a, b) => b.count - a.count),
    byLocation: [...locations.entries()].map(([key, count]) => {
      const [country, region] = key.split('|')
      return { country, region, count }
    }).sort((a, b) => b.count - a.count),
    byDay,
  }
}

export function registerAnalyticsRoutes(app: Express, rootDir: string, siteId: 'oikka' | 'isshin', requireAuth: RequestHandler) {
  app.post('/api/analytics/event', async (req: Request, res: Response) => {
    if (limited(req)) {
      res.status(429).json({ error: 'Límite de eventos alcanzado' })
      return
    }
    const type = req.body?.type
    const rawPath = typeof req.body?.path === 'string' ? req.body.path : '/'
    const rawSource = typeof req.body?.source === 'string' ? req.body.source : 'unknown'
    if (!isEventType(type) || !rawPath.startsWith('/') || rawPath.length > 120 || /[?\s]/.test(rawPath)) {
      res.status(400).json({ error: 'Evento inválido' })
      return
    }
    if (!/^[a-z0-9][a-z0-9:_-]{0,59}$/i.test(rawSource)) {
      res.status(400).json({ error: 'Origen inválido' })
      return
    }
    const day = new Date().toISOString().slice(0, 10)
    const location = type === 'page_view' ? locationFromHeaders(req) : { country: '', region: '' }
    await saveEvent(siteId, rootDir, { day, type, path: rawPath, source: rawSource, country: location.country || undefined, region: location.region || undefined, count: 1 })
    res.status(204).end()
  })

  app.get('/api/admin/analytics', requireAuth, async (req, res) => {
    const requested = Number(req.query.days)
    const days = requested === 7 ? 7 : 30
    const rows = await readRows(siteId, rootDir)
    res.json(buildDashboard(rows.filter((row) => row.day >= retentionFloor()), days))
  })
}
