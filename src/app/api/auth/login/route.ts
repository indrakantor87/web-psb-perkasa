import { prisma } from '@/lib/prisma'
import { login } from '@/lib/auth'
import bcrypt from 'bcryptjs'
import { NextResponse } from 'next/server'
import { loginSchema } from '@/lib/validations'
import { ensureUserDivisionColumn } from '@/lib/db-init'
import { logSecurityEvent } from '@/lib/security-log'

// Hash dummy untuk menyamakan waktu respons saat user tidak ditemukan,
// agar tidak terjadi enumerasi user via timing attack.
let dummyHashPromise: Promise<string> | null = null
function getDummyHash() {
  if (!dummyHashPromise) dummyHashPromise = bcrypt.hash('timing-equalizer', 10)
  return dummyHashPromise
}

export async function POST(request: Request) {
  try {
    await ensureUserDivisionColumn().catch(() => {})

    const body = await request.json()
    
    // Validate input
    const result = loginSchema.safeParse(body)
    if (!result.success) {
      await logSecurityEvent({
        action: 'LOGIN_FAILED',
        request,
        user: null,
        meta: { reason: 'invalid_input' },
      }).catch(() => {})
      return NextResponse.json(
        { message: 'Invalid input', errors: result.error.flatten() },
        { status: 400 }
      )
    }

    const { username, password, rememberMe } = result.data

    // Normalize username to lowercase for case-insensitive login
    const normalizedUsername = username.toLowerCase()

    const user = await prisma.user.findUnique({
      where: { username: normalizedUsername },
    })

    let isPasswordValid = false
    if (user) {
      isPasswordValid = await bcrypt.compare(password, user.password)
    } else {
      // Tetap jalankan bcrypt agar waktu respons setara dengan kasus user ada.
      await bcrypt.compare(password, await getDummyHash())
    }
    if (!user || !isPasswordValid) {
      await logSecurityEvent({
        action: 'LOGIN_FAILED',
        request,
        user: null,
        meta: { username: normalizedUsername, reason: 'invalid_credentials' },
      }).catch(() => {})
      return NextResponse.json({ message: 'Invalid credentials' }, { status: 401 })
    }

    const sessionUser = {
      id: user.id,
      name: user.name,
      username: user.username,
      role: user.role,
      division: user.division ?? null,
      position: user.position ?? null,
      subdivision: user.subdivision ?? null,
    }
    await login(sessionUser, rememberMe)
    await logSecurityEvent({
      action: 'LOGIN_SUCCESS',
      request,
      user: { id: sessionUser.id, username: sessionUser.username, role: sessionUser.role },
      meta: { rememberMe: Boolean(rememberMe) },
    }).catch(() => {})

    return NextResponse.json(sessionUser)
  } catch (error) {
    console.error('Login error:', error)
    if (process.env.NODE_ENV !== 'production') {
      const msg = String(error instanceof Error ? error.message : error)
      if (msg.includes('PrismaClientInitializationError')) {
        return NextResponse.json(
          { message: 'Database connection failed. Periksa DATABASE_URL / DIRECT_URL di .env' },
          { status: 500 }
        )
      }
    }
    return NextResponse.json(
      { message: 'Internal server error' },
      { status: 500 }
    )
  }
}
