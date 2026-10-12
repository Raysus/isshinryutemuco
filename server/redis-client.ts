import { createClient } from 'redis'

const redisUrl = process.env.REDIS_URL
if (process.env.NODE_ENV === 'production' && !redisUrl) {
  throw new Error('REDIS_URL must be configured in production')
}

export const redisClient = redisUrl ? createClient({ url: redisUrl }) : null

if (redisClient) {
  redisClient.on('error', (error) => console.error('Redis connection error:', error.message))
  await redisClient.connect()
}
