import 'dotenv/config'
import bcrypt from 'bcryptjs'
import cors from 'cors'
import express from 'express'
import session from 'express-session'
import { RedisStore } from 'connect-redis'
import { redisClient } from './redis-client.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import multer from 'multer'
import { randomUUID } from 'node:crypto'
import {
  ensureAdminUser,
  ensureDataFiles,
  readNews,
  readUsers,
  writeNews,
  writeUsers,
  type NewsItem,
} from './store.js'
import { registerMediaRoutes } from './media-routes.js'
import { loginBlocked, recordLoginFailure, recordLoginSuccess } from './login-limiter.js'
import { registerEventRoutes } from './events-routes.js'
import { registerAnalyticsRoutes } from './analytics.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const rootDir = path.resolve(__dirname, '..')
const uploadsDir = path.join(rootDir, 'uploads')
const port = Number(process.env.PORT ?? 3001)
const isProd = process.env.NODE_ENV === 'production'
const configuredSessionSecret = process.env.SESSION_SECRET
if (isProd && !configuredSessionSecret) {
  throw new Error('SESSION_SECRET must be configured in production')
}
const sessionSecret = configuredSessionSecret ?? 'dev-change-me-isshin-akira'
const cookieSecure = process.env.COOKIE_SECURE === 'true'
if (isProd && !cookieSecure) {
  throw new Error('COOKIE_SECURE must be true in production')
}
ensureDataFiles(rootDir)
ensureAdminUser(rootDir)
fs.mkdirSync(uploadsDir, { recursive: true })

declare module 'express-session' {
  interface SessionData {
    userId?: string
    email?: string
  }
}

const app = express()
// Behind Caddy: without this, express-session will not issue a secure cookie over the proxied HTTP hop.
if (cookieSecure) app.set('trust proxy', 1)

app.use(
  cors({
    origin: process.env.CORS_ORIGIN ?? 'http://127.0.0.1:5173',
    credentials: true,
  }),
)

const allowedOrigin = process.env.CORS_ORIGIN ?? 'http://127.0.0.1:5173'
// SameSite=Lax is the primary CSRF barrier; reject cross-site browser mutations as defense in depth.
app.use((req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('origin')
    if (origin && origin !== allowedOrigin) {
      res.status(403).json({ error: 'Origen no permitido' })
      return
    }
    if (req.get('sec-fetch-site') === 'cross-site') {
      res.status(403).json({ error: 'Solicitud cross-site bloqueada' })
      return
    }
  }
  next()
})

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  next()
})
app.use(express.json({ limit: '1mb' }))
app.use(express.urlencoded({ extended: true, limit: '1mb', parameterLimit: 100 }))
app.use(
  session({
    name: 'isshin.sid',
    secret: sessionSecret,
    ...(redisClient
      ? { store: new RedisStore({ client: redisClient, prefix: 'isshin:sess:' }) }
      : {}),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: cookieSecure,
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  }),
)
app.use(
  '/uploads',
  express.static(uploadsDir, {
    dotfiles: 'deny',
    index: false,
    setHeaders(res) {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
      res.setHeader('Cache-Control', 'public, max-age=86400')
    },
  }),
)

const upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.jpg'
      cb(null, `${Date.now()}-${randomUUID()}${ext}`)
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase()
    const allowed = new Map([
      ['.jpg', 'image/jpeg'],
      ['.jpeg', 'image/jpeg'],
      ['.png', 'image/png'],
      ['.webp', 'image/webp'],
      ['.gif', 'image/gif'],
    ])
    if (allowed.get(ext) !== file.mimetype) {
      cb(new Error('Formato inválido. Usa JPG, PNG, WebP o GIF'))
      return
    }
    cb(null, true)
  },
})

const videoUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, uploadsDir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || '.mp4'
      cb(null, `${Date.now()}-${randomUUID()}${ext}`)
    },
  }),
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase()
    const allowed = new Map([
      ['.mp4', new Set(['video/mp4'])],
      ['.m4v', new Set(['video/mp4', 'video/x-m4v'])],
      ['.webm', new Set(['video/webm'])],
      ['.mov', new Set(['video/quicktime'])],
    ])
    if (allowed.get(ext)?.has(file.mimetype)) {
      cb(null, true)
      return
    }
    cb(new Error('Formato inválido. Usa MP4, WebM o MOV con extensión y tipo MIME coincidentes'))
  },
})



function toPublicUser(user: { id: string; email: string; name?: string }) {
  return {
    id: user.id,
    email: user.email,
    name: user.name?.trim() || null,
  }
}

function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  if (!req.session.userId) {
    res.status(401).json({ error: 'No autenticado' })
    return
  }
  next()
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true })
})

app.get('/api/auth/me', (req, res) => {
  if (!req.session.userId || !req.session.email) {
    res.status(401).json({ error: 'No autenticado' })
    return
  }
  const users = readUsers(rootDir)
  const user = users.find((item) => item.id === req.session.userId)
  if (!user) {
    res.status(401).json({ error: 'No autenticado' })
    return
  }
  res.json(toPublicUser(user))
})

app.post('/api/auth/login', async (req, res) => {
  const email = String(req.body.email ?? '')
    .trim()
    .toLowerCase()
  const password = String(req.body.password ?? '')

  if (!email || !password) {
    res.status(400).json({ error: 'Email y contraseña son obligatorios' })
    return
  }
  if (await loginBlocked(req, res, email)) return

  const users = readUsers(rootDir)
  const user = users.find((item) => item.email === email)
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    await recordLoginFailure(req, email)
    res.status(401).json({ error: 'Credenciales inválidas' })
    return
  }

  await recordLoginSuccess(req)
  req.session.regenerate((error) => {
    if (error) {
      res.status(500).json({ error: 'No se pudo iniciar sesión' })
      return
    }
    req.session.userId = user.id
    req.session.email = user.email
    req.session.save((saveError) => {
      if (saveError) {
        res.status(500).json({ error: 'No se pudo iniciar sesión' })
        return
      }
      res.json(toPublicUser(user))
    })
  })
})

app.post('/api/auth/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('isshin.sid')
    res.json({ ok: true })
  })
})

app.patch('/api/auth/me', requireAuth, async (req, res) => {
  const users = readUsers(rootDir)
  const index = users.findIndex((item) => item.id === req.session.userId)
  if (index < 0) {
    res.status(401).json({ error: 'No autenticado' })
    return
  }

  const current = users[index]
  const name =
    req.body.name === undefined ? current.name : String(req.body.name ?? '').trim()
  const emailRaw = req.body.email === undefined ? current.email : String(req.body.email ?? '').trim().toLowerCase()
  const currentPassword = String(req.body.currentPassword ?? '')
  const newPassword = String(req.body.newPassword ?? '')

  if (!emailRaw) {
    res.status(400).json({ error: 'El correo es obligatorio' })
    return
  }

  if (emailRaw !== current.email) {
    if (users.some((item, i) => i !== index && item.email === emailRaw)) {
      res.status(400).json({ error: 'Ese correo ya está en uso' })
      return
    }
  }

  let passwordHash = current.passwordHash
  if (newPassword) {
    if (newPassword.length < 8) {
      res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres' })
      return
    }
    if (!currentPassword || !(await bcrypt.compare(currentPassword, current.passwordHash))) {
      res.status(400).json({ error: 'La contraseña actual no es correcta' })
      return
    }
    passwordHash = await bcrypt.hash(newPassword, 10)
  }

  users[index] = {
    ...current,
    name: name || undefined,
    email: emailRaw,
    passwordHash,
  }
  writeUsers(rootDir, users)
  req.session.email = emailRaw
  res.json(toPublicUser(users[index]))
})

app.get('/api/news', (_req, res) => {
  const news = readNews(rootDir).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )
  res.json(news)
})

app.post('/api/news', requireAuth, upload.single('image'), (req, res) => {
  const title = String(req.body.title ?? '').trim()
  const body = String(req.body.body ?? '').trim()

  if (!title || !body) {
    res.status(400).json({ error: 'Título y contenido son obligatorios' })
    return
  }

  const item: NewsItem = {
    id: randomUUID(),
    title,
    body,
    imageUrl: req.file ? `/uploads/${req.file.filename}` : null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    authorEmail: req.session.email ?? 'admin',
  }

  const news = readNews(rootDir)
  news.unshift(item)
  writeNews(rootDir, news)
  res.status(201).json(item)
})

app.put('/api/news/:id', requireAuth, upload.single('image'), (req, res) => {
  const news = readNews(rootDir)
  const index = news.findIndex((item) => item.id === req.params.id)
  if (index < 0) {
    res.status(404).json({ error: 'Noticia no encontrada' })
    return
  }

  const title = String(req.body.title ?? news[index].title).trim()
  const body = String(req.body.body ?? news[index].body).trim()
  if (!title || !body) {
    res.status(400).json({ error: 'Título y contenido son obligatorios' })
    return
  }

  const current = news[index]
  news[index] = {
    ...current,
    title,
    body,
    imageUrl: req.file ? `/uploads/${req.file.filename}` : current.imageUrl,
    updatedAt: new Date().toISOString(),
  }
  writeNews(rootDir, news)
  res.json(news[index])
})

registerMediaRoutes(app, rootDir, requireAuth, upload, videoUpload)
registerEventRoutes(app, rootDir, requireAuth, upload)
registerAnalyticsRoutes(app, rootDir, 'isshin', requireAuth)

app.delete('/api/news/:id', requireAuth, (req, res) => {
  const news = readNews(rootDir)
  const next = news.filter((item) => item.id !== req.params.id)
  if (next.length === news.length) {
    res.status(404).json({ error: 'Noticia no encontrada' })
    return
  }
  writeNews(rootDir, next)
  res.json({ ok: true })
})

app.use(
  (
    err: Error,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    res.status(400).json({ error: err.message || 'Error en la solicitud' })
  },
)

if (isProd) {
  const distDir = path.join(rootDir, 'dist')
  app.use(express.static(distDir))
  app.get(/.*/, (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'))
  })
}

const server = app.listen(port, () => {
  console.log(`API listening on http://127.0.0.1:${port}`)
})
server.timeout = 15 * 60 * 1000
server.headersTimeout = 16 * 60 * 1000
server.requestTimeout = 16 * 60 * 1000
