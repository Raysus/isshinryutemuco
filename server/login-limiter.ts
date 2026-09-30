import type { Request, Response } from 'express'

const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILS_PER_IP = 10
// Distributed guessing against the single admin account; high enough that a real admin is rarely locked out.
const MAX_FAILS_PER_ACCOUNT = 30

type Bucket = { count: number; resetAt: number }

const byIp = new Map<string, Bucket>()
const byAccount = new Map<string, Bucket>()

function current(map: Map<string, Bucket>, key: string, now: number) {
  const bucket = map.get(key)
  if (!bucket || bucket.resetAt <= now) return null
  return bucket
}

function bump(map: Map<string, Bucket>, key: string, now: number) {
  const bucket = current(map, key, now)
  if (bucket) bucket.count += 1
  else map.set(key, { count: 1, resetAt: now + WINDOW_MS })
}

setInterval(() => {
  const now = Date.now()
  for (const map of [byIp, byAccount]) {
    for (const [key, bucket] of map) if (bucket.resetAt <= now) map.delete(key)
  }
}, WINDOW_MS).unref()

/** Returns true (and answers 429) when this login attempt must be rejected before checking the password. */
export function loginBlocked(req: Request, res: Response, email: string): boolean {
  const now = Date.now()
  const ip = current(byIp, req.ip ?? 'unknown', now)
  const account = current(byAccount, email, now)
  const blocked =
    (ip && ip.count >= MAX_FAILS_PER_IP ? ip : null) ??
    (account && account.count >= MAX_FAILS_PER_ACCOUNT ? account : null)
  if (!blocked) return false
  res.setHeader('Retry-After', String(Math.ceil((blocked.resetAt - now) / 1000)))
  res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' })
  return true
}

export function recordLoginFailure(req: Request, email: string) {
  const now = Date.now()
  bump(byIp, req.ip ?? 'unknown', now)
  if (email) bump(byAccount, email, now)
}

export function recordLoginSuccess(req: Request) {
  byIp.delete(req.ip ?? 'unknown')
}
