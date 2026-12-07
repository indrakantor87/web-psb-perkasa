import { jwtVerify, SignJWT } from 'jose'
import { cookies } from 'next/headers'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

let cachedKey: Uint8Array | null = null
const encoder = new TextEncoder()

function getJwtKey() {
  if (cachedKey) return cachedKey

  const envSecret = String(process.env.JWT_SECRET_KEY ?? '').trim()
  if (!envSecret) {
    // Fail-closed: produksi wajib menyetel JWT_SECRET_KEY. Tanpa ini sesi
    // dapat dipalsukan karena secret berada di dalam source code.
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET_KEY wajib diset di lingkungan produksi')
    }
    cachedKey = encoder.encode('rahasia-perkasa-networks-2026')
    return cachedKey
  }

  cachedKey = encoder.encode(envSecret)
  return cachedKey
}

export type SessionUser = {
  id: number
  name: string
  username: string
  role: string
  division?: string | null
  position?: string | null
  subdivision?: string | null
}

export type SessionData = {
  user: SessionUser
  expires: string
  rememberMe?: boolean
}

export async function encrypt(payload: Record<string, unknown>, expiresIn: string = '24h') {
  return await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(expiresIn)
    .sign(getJwtKey())
}

export async function decrypt(input: string): Promise<SessionData> {
  const { payload } = await jwtVerify(input, getJwtKey(), {
    algorithms: ['HS256'],
  })
  return payload as unknown as SessionData
}

export async function login(userData: SessionUser, rememberMe: boolean = false) {
  const expiresIn = rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000
  const expires = new Date(Date.now() + expiresIn)
  
  const session = await encrypt({ user: userData, expires: expires.toISOString(), rememberMe }, rememberMe ? '30d' : '24h')

  const cookieStore = await cookies()
  cookieStore.set('session', session, {
    expires,
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  })
}

export async function logout() {
  const cookieStore = await cookies()
  cookieStore.set('session', '', {
    expires: new Date(0),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  })
}

export async function getSession() {
  const cookieStore = await cookies()
  const session = cookieStore.get('session')?.value
  if (!session) return null
  try {
    const parsed = await decrypt(session)
    // Refresh field yang berpengaruh pada akses & scope (position, subdivision,
    // division, role, name) dari DB. Session cookie hanya snapshot saat login,
    // sehingga perubahan jabatan/divisi oleh admin langsung tercermin tanpa
    // perlu login ulang.
    try {
      const fresh = await prisma.user.findUnique({
        where: { id: parsed.user.id },
        select: { position: true, subdivision: true, division: true, role: true, name: true },
      })
      if (fresh) {
        parsed.user = {
          ...parsed.user,
          position: fresh.position ?? null,
          subdivision: fresh.subdivision ?? null,
          division: fresh.division ?? parsed.user.division ?? null,
          role: fresh.role ?? parsed.user.role,
          name: fresh.name ?? parsed.user.name,
        }
      }
    } catch {
      // Abaikan kegagalan DB; gunakan data session yang ada.
    }
    return parsed
  } catch {
    return null
  }
}

export async function updateSession(request: NextRequest) {
  const session = request.cookies.get('session')?.value
  if (!session) return

  const parsed = await decrypt(session)
  
  const expiresIn = parsed.rememberMe ? 30 * 24 * 60 * 60 * 1000 : 24 * 60 * 60 * 1000
  parsed.expires = new Date(Date.now() + expiresIn).toISOString()
  
  const res = NextResponse.next()
  res.cookies.set({
    name: 'session',
    value: await encrypt(parsed, parsed.rememberMe ? '30d' : '24h'),
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: new Date(parsed.expires),
  })
  return res
}
