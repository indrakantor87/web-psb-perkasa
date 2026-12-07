import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'
import { decrypt } from '@/lib/auth'
import { canAccessMenu, getDefaultPathForRole, isPriorityMutationBlocked } from '@/lib/access'

type RateEntry = { count: number; lastReset: number }
const globalRateLimit = new Map<string, RateEntry>()
const loginRateLimit = new Map<string, RateEntry>()
let rateLimitTick = 0

function checkRate(map: Map<string, RateEntry>, key: string, limit: number, windowMs: number) {
  const now = Date.now()
  const entry = map.get(key)
  if (!entry || now - entry.lastReset > windowMs) {
    map.set(key, { count: 1, lastReset: now })
    return true
  }
  entry.count += 1
  return entry.count <= limit
}

// Bersihkan entri kedaluwarsa agar Map tidak tumbuh tanpa batas (anti memory leak).
function evictStale(map: Map<string, RateEntry>, windowMs: number) {
  const now = Date.now()
  for (const [key, entry] of map) {
    if (now - entry.lastReset > windowMs) map.delete(key)
  }
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname
  if (/\.[^/]+$/.test(pathname)) {
    return NextResponse.next()
  }

  const ip =
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    request.headers.get('x-real-ip') ??
    '127.0.0.1'
  const windowMs = 60 * 1000

  if (++rateLimitTick % 500 === 0) {
    evictStale(globalRateLimit, windowMs)
    evictStale(loginRateLimit, windowMs)
  }

  if (!checkRate(globalRateLimit, ip, 100, windowMs)) {
    return new NextResponse('Too Many Requests', { status: 429 })
  }
  // Batas lebih ketat khusus login untuk memperlambat brute-force.
  if (pathname === '/api/auth/login' && !checkRate(loginRateLimit, ip, 15, windowMs)) {
    return new NextResponse('Too Many Requests', { status: 429 })
  }

  const session = request.cookies.get('session')?.value

  let currentUser = null
  if (session) {
    try {
      const payload = await decrypt(session)
      currentUser = payload.user
    } catch {
      // invalid session
    }
  }

  if (
    currentUser &&
    pathname.startsWith('/api/') &&
    isPriorityMutationBlocked(currentUser.role, request.method, pathname)
  ) {
    return NextResponse.json({ error: 'Role Priority hanya dapat melihat data.' }, { status: 403 })
  }

  const publicPaths = ['/login', '/api/auth/login']
  const isPublicPath = publicPaths.includes(pathname)

  // Default-deny untuk API: hanya endpoint publik & cron (yang punya auth
  // Bearer sendiri) yang boleh diakses tanpa sesi.
  const apiPublicPaths = ['/api/auth/login', '/api/auth/logout', '/api/auth/me']
  const isPublicApi = apiPublicPaths.includes(pathname) || pathname.startsWith('/api/cron/')
  if (!currentUser && pathname.startsWith('/api/') && !isPublicApi) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  if (!currentUser && !isPublicPath && !pathname.startsWith('/_next') && !pathname.startsWith('/api')) {
    return NextResponse.redirect(new URL('/login', request.url))
  }

  if (currentUser && pathname === '/login') {
    return NextResponse.redirect(new URL(
      getDefaultPathForRole(currentUser.role, currentUser.position, currentUser.subdivision, currentUser.division),
      request.url
    ))
  }

  if (currentUser) {
    if (
      pathname === '/' &&
      !canAccessMenu(currentUser.role, 'dashboard', currentUser.position, currentUser.subdivision, currentUser.division)
    ) {
      return NextResponse.redirect(new URL(
        getDefaultPathForRole(currentUser.role, currentUser.position, currentUser.subdivision, currentUser.division),
        request.url
      ))
    }
  }

  const response = NextResponse.next()

  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)')
  // 'unsafe-eval' hanya diperlukan pada dev; di produksi dihilangkan untuk
  // memperkuat mitigasi XSS.
  const scriptSrc = process.env.NODE_ENV === 'production'
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-eval' 'unsafe-inline'"
  response.headers.set(
    'Content-Security-Policy',
    `default-src 'self'; ${scriptSrc}; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data: https:; font-src 'self' data:;`
  )
  response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload')

  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.*\\.(?:png|jpg|jpeg|gif|webp|svg|ico)$).*)'],
}
