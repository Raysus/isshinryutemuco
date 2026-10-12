import type { Request, Response } from 'express'
import { createHash } from 'node:crypto'
import { redisClient } from './redis-client.js'

const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILS_PER_IP = 10
// Distributed guessing against the single admin account; high enough that a real admin is rarely locked out.
const MAX_FAILS_PER_ACCOUNT = 30

type Bucket = { count: number; resetAt: number }

const byIp = new Map<string, Bucket>()
const byAccount = new Map<string, Bucket>()

const incrementScript = `
  local n = redis.call('INCR', KEYS[1])
  if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
  return n
`

const blockedScript = `
  local ip = tonumber(redis.call('GET', KEYS[1]) or '0')
  local account = tonumber(redis.call('GET', KEYS[2]) or '0')
  if ip >= tonumber(ARGV[1]) then return {1, redis.call('TTL', KEYS[1])} end
  if account >= tonumber(ARGV[2]) then return {1, redis.call('TTL', KEYS[2])} end
  return {0, 0}
`

function keyFor(kind: 'ip' | 'account', value: string) {
  const digest = createHash('sha256').update(value).digest('hex')
  return `login:${kind}:${digest}`
}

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
export async function loginBlocked(req: Request, res: Response, email: string): Promise<boolean> {
  const now = Date.now()
  if (redisClient) {
    const result = (await redisClient.eval(blockedScript, {
      keys: [keyFor('ip', req.ip ?? 'unknown'), keyFor('account', email)],
      arguments: [String(MAX_FAILS_PER_IP), String(MAX_FAILS_PER_ACCOUNT)],
    })) as number[]
    if (Number(result[0]) === 0) return false
    res.setHeader('Retry-After', String(Math.max(1, Number(result[1]))))
    res.status(429).json({ error: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.' })
    return true
  }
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

export async function recordLoginFailure(req: Request, email: string): Promise<void> {
  if (redisClient) {
    const windowSeconds = String(WINDOW_MS / 1000)
    await Promise.all([
      redisClient.eval(incrementScript, {
        keys: [keyFor('ip', req.ip ?? 'unknown')],
        arguments: [windowSeconds],
      }),
      redisClient.eval(incrementScript, {
        keys: [keyFor('account', email)],
        arguments: [windowSeconds],
      }),
    ])
    return
  }
  const now = Date.now()
  bump(byIp, req.ip ?? 'unknown', now)
  if (email) bump(byAccount, email, now)
}

export async function recordLoginSuccess(req: Request): Promise<void> {
  if (redisClient) {
    await redisClient.del(keyFor('ip', req.ip ?? 'unknown'))
    return
  }
  byIp.delete(req.ip ?? 'unknown')
}
