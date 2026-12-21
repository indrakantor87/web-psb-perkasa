import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import {
  canManageFieldAssignments,
  canSubmitFieldCheckpoint,
  canViewFieldCheckpoints,
} from '@/lib/access'
import { forbiddenResponse, requireSession, unauthorizedResponse } from '@/lib/access-server'
import { ensureFieldCheckpointTablesOnce } from '@/lib/field-checkpoint-schema'
import {
  CHECKPOINT_SESSION_LABELS,
  MAX_CHECKPOINT_ACCURACY_M,
  MAX_CHECKPOINT_SPEED_KMH,
  MIN_CHECKPOINT_INTERVAL_SECONDS,
  computeCheckpointSuspicion,
  haversineDistanceKm,
  impliedSpeedKmh,
  isSessionAllowedAt,
  isValidCoordinate,
  jakartaStartOfDay,
  jakartaStartOfDayFromKey,
  parseCheckpointSession,
  sessionWindowError,
} from '@/lib/field-checkpoint'
import { jakartaDayKey, jakartaMonthRange } from '@/lib/jakarta-time'

export const runtime = 'nodejs'

const MAX_PHOTO_CHARS = 6_000_000

const checkpointInclude = {
  area: { select: { id: true, name: true } },
  assignment: {
    select: {
      id: true,
      areaPagi: { select: { id: true, name: true } },
      areaSore: { select: { id: true, name: true } },
    },
  },
} as const

type CheckpointWithRelations = Prisma.FieldCheckpointGetPayload<{ include: typeof checkpointInclude }>

function serializeCheckpoint(checkpoint: CheckpointWithRelations) {
  return {
    id: checkpoint.id,
    assignmentId: checkpoint.assignmentId,
    marketingName: checkpoint.marketingName,
    date: jakartaDayKey(checkpoint.date),
    session: checkpoint.session,
    checkInAt: checkpoint.checkInAt,
    latitude: checkpoint.latitude,
    longitude: checkpoint.longitude,
    accuracy: checkpoint.accuracy,
    area: checkpoint.area ?? null,
    areaPagi: checkpoint.assignment?.areaPagi ?? null,
    areaSore: checkpoint.assignment?.areaSore ?? null,
    notes: checkpoint.notes,
    hasPhoto: Boolean(checkpoint.photo),
    photoUrl: checkpoint.photo ? `/api/field-checkpoints/${checkpoint.id}/photo` : null,
    speed: checkpoint.speed ?? null,
    heading: checkpoint.heading ?? null,
    suspicionScore: checkpoint.suspicionScore ?? 0,
    suspicionReasons: checkpoint.suspicionReasons ?? null,
  }
}

function validPhotoDataUri(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (trimmed.length > MAX_PHOTO_CHARS) return null
  return /^data:image\/[A-Za-z-+/]+;base64,/.test(trimmed) ? trimmed : null
}

/**
 * IP klien dari header standar (di belakang proxy/load balancer).
 * Mengembalikan null bila tidak bisa dideteksi.
 */
function getClientIp(request: Request): string | null {
  const forwarded = request.headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
  }
  const real = request.headers.get('x-real-ip')?.trim()
  if (real) return real
  return null
}

/**
 * Geolokasi IP (opsional). Hanya berjalan bila env CHECKPOINT_ENABLE_IP_GEO=1.
 * Best-effort: selalu mengembalikan null bila gagal/tidak diaktifkan, tidak pernah
 * melempar error agar tidak menghalangi submit. Digunakan sebagai sinyal audit
 * (selisih lokasi GPS vs IP), bukan pemblokir.
 */
async function geolocateIp(ip: string | null): Promise<{ lat: number; lng: number } | null> {
  if (!ip) return null
  if (process.env.CHECKPOINT_ENABLE_IP_GEO !== '1') return null
  if (ip === '127.0.0.1' || ip.startsWith('192.168.') || ip.startsWith('10.')) return null
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 2500)
    const res = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
      signal: controller.signal,
    })
    clearTimeout(timer)
    if (!res.ok) return null
    const data = (await res.json()) as { latitude?: number; longitude?: number }
    const lat = Number(data.latitude)
    const lng = Number(data.longitude)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
    return { lat, lng }
  } catch {
    return null
  }
}

export async function GET(request: Request) {
  const session = await getSession()
  if (!session) return unauthorizedResponse()
  const { role, position, subdivision, division, name } = session.user
  if (!canViewFieldCheckpoints(role, position, subdivision, division)) return forbiddenResponse()

  await ensureFieldCheckpointTablesOnce()

  const { searchParams } = new URL(request.url)
  const dateParam = searchParams.get('date')
  const monthParam = searchParams.get('month')
  const yearParam = searchParams.get('year')
  const marketingParam = (searchParams.get('marketing') ?? '').trim()

  const where: Prisma.FieldCheckpointWhereInput = {}

  if (dateParam) {
    const day = jakartaStartOfDayFromKey(dateParam)
    if (!day) return NextResponse.json({ error: 'Tanggal tidak valid' }, { status: 400 })
    where.date = day
  } else if (monthParam && yearParam) {
    const month = parseInt(monthParam, 10)
    const year = parseInt(yearParam, 10)
    if (!Number.isFinite(month) || !Number.isFinite(year) || month < 1 || month > 12) {
      return NextResponse.json({ error: 'Periode tidak valid' }, { status: 400 })
    }
    const { start, end } = jakartaMonthRange(year, month)
    where.date = { gte: start, lt: end }
  }

  if (!canManageFieldAssignments(role, position, subdivision, division)) {
    where.marketingName = { equals: name, mode: 'insensitive' }
  } else if (marketingParam) {
    where.marketingName = { contains: marketingParam, mode: 'insensitive' }
  }

  try {
    const checkpoints = await prisma.fieldCheckpoint.findMany({
      where,
      include: checkpointInclude,
      orderBy: [{ date: 'desc' }, { checkInAt: 'asc' }],
    })
    return NextResponse.json(checkpoints.map(serializeCheckpoint))
  } catch (error) {
    console.error('Failed to fetch field checkpoints:', error)
    return NextResponse.json({ error: 'Failed to fetch checkpoints' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  if (!session) return unauthorizedResponse()
  if (!canSubmitFieldCheckpoint(session.user.role)) return forbiddenResponse()
  const activeSession = requireSession(session)

  await ensureFieldCheckpointTablesOnce()

  try {
    const body = await request.json()
    const { session: sessionParam, latitude, longitude, accuracy, speed, heading, photo, notes, deviceInfo } = body

    const checkpointSession = parseCheckpointSession(sessionParam)
    if (!checkpointSession) {
      return NextResponse.json({ error: 'Sesi check point tidak valid' }, { status: 400 })
    }

    const now = new Date()
    if (!isSessionAllowedAt(checkpointSession, now)) {
      return NextResponse.json({ error: sessionWindowError(checkpointSession) }, { status: 400 })
    }

    if (!isValidCoordinate(latitude, longitude)) {
      return NextResponse.json({ error: 'Koordinat lokasi tidak valid' }, { status: 400 })
    }

    // Guard 1: akurasi GPS harus tersedia dan cukup baik. Lokasi tanpa lock GPS
    // (akurasi > MAX) dianggap tidak andal dan ditolak — ini juga mengurangi
    // manipulasi via lokasi berbasis IP/WiFi yang akurasinya sangat buruk.
    const accuracyValue = Number(accuracy)
    if (!Number.isFinite(accuracyValue) || accuracyValue <= 0) {
      return NextResponse.json(
        { error: 'Akurasi lokasi tidak tersedia. Pastikan GPS aktif dan izin lokasi diberikan.' },
        { status: 400 },
      )
    }
    if (accuracyValue > MAX_CHECKPOINT_ACCURACY_M) {
      return NextResponse.json(
        {
          error: `Akurasi lokasi terlalu buruk (${Math.round(accuracyValue)} m). Coba di area terbuka agar GPS terkunci.`,
        },
        { status: 400 },
      )
    }

    const day = jakartaStartOfDay(now)
    const marketingName = activeSession.user.name
    const clientIp = getClientIp(request)

    const assignment = await prisma.fieldAssignment.findFirst({
      where: { date: day, marketingName: { equals: marketingName, mode: 'insensitive' } },
    })

    if (!assignment) {
      return NextResponse.json(
        { error: 'Belum ada penugasan dari SPV untuk hari ini' },
        { status: 400 },
      )
    }
    if (assignment.status && assignment.status.toUpperCase() !== 'ACTIVE') {
      return NextResponse.json({ error: 'Penugasan hari ini tidak aktif' }, { status: 400 })
    }

    const areaId = checkpointSession === 'PAGI' ? assignment.areaPagiId : assignment.areaSoreId

    // Guard 2 & 3: bandingkan dengan check point terakhir user dalam 24 jam terakhir
    // untuk mendeteksi teleport (fake GPS) dan membatasi spam submit.
    const since24h = new Date(now.getTime() - 24 * 60 * 60 * 1000)
    const previousCheckpoint = await prisma.fieldCheckpoint.findFirst({
      where: { marketingName: { equals: marketingName, mode: 'insensitive' }, checkInAt: { gte: since24h } },
      orderBy: { checkInAt: 'desc' },
    })

    let impliedSpeed: number | null = null
    if (previousCheckpoint) {
      const elapsedMs = now.getTime() - previousCheckpoint.checkInAt.getTime()
      // Rate limit: jeda minimum antar submit.
      if (elapsedMs < MIN_CHECKPOINT_INTERVAL_SECONDS * 1000) {
        return NextResponse.json(
          { error: 'Terlalu sering mengirim check point. Coba beberapa saat lagi.' },
          { status: 429 },
        )
      }
      const distanceKm = haversineDistanceKm(
        Number(latitude),
        Number(longitude),
        previousCheckpoint.latitude,
        previousCheckpoint.longitude,
      )
      impliedSpeed = impliedSpeedKmh(distanceKm, elapsedMs)
      // Teleport: perpindahan lokasi mustahil secara fisik (mis. pindah 100 km dalam 1 menit).
      if (impliedSpeed !== null && impliedSpeed > MAX_CHECKPOINT_SPEED_KMH) {
        return NextResponse.json(
          {
            error: `Lokasi tidak konsisten dengan check point sebelumnya (perpindahan ~${Math.round(
              impliedSpeed,
            )} km/jam).`,
          },
          { status: 400 },
        )
      }
    }

    // Guard 4 (opsional): cross-check lokasi GPS vs lokasi IP klien.
    // Hanya sinyal audit, tidak memblokir (koneksi seluler bisa lewat gateway jauh).
    const ipLocation = await geolocateIp(clientIp)
    const ipMismatchKm =
      ipLocation !== null
        ? haversineDistanceKm(Number(latitude), Number(longitude), ipLocation.lat, ipLocation.lng)
        : null

    const speedValue = Number(speed)
    const headingValue = Number(heading)

    const suspicion = computeCheckpointSuspicion({
      accuracy: accuracyValue,
      speed: Number.isFinite(speedValue) ? speedValue : null,
      impliedSpeedKmh: impliedSpeed,
      ipMismatchKm,
    })

    const photoValue = validPhotoDataUri(photo)
    const notesValue = typeof notes === 'string' ? notes.trim().replace(/\s+/g, ' ') : ''
    const deviceInfoValue =
      typeof deviceInfo === 'string' ? deviceInfo.trim().slice(0, 300) || null : null

    const data = {
      assignmentId: assignment.id,
      marketingName,
      date: day,
      session: checkpointSession,
      checkInAt: now,
      latitude: Number(latitude),
      longitude: Number(longitude),
      accuracy: accuracyValue,
      areaId,
      photo: photoValue,
      notes: notesValue || null,
      deviceInfo: deviceInfoValue,
      speed: Number.isFinite(speedValue) ? speedValue : null,
      heading: Number.isFinite(headingValue) ? headingValue : null,
      suspicionScore: suspicion.score,
      suspicionReasons: suspicion.reasons.length ? suspicion.reasons.join('; ') : null,
      clientIp,
    }

    const checkpoint = await prisma.fieldCheckpoint.upsert({
      where: {
        marketingName_date_session: { marketingName, date: day, session: checkpointSession },
      },
      create: data,
      update: {
        assignmentId: assignment.id,
        checkInAt: now,
        latitude: data.latitude,
        longitude: data.longitude,
        accuracy: data.accuracy,
        areaId: data.areaId,
        ...(photoValue ? { photo: photoValue } : {}),
        notes: data.notes,
        deviceInfo: data.deviceInfo,
        speed: data.speed,
        heading: data.heading,
        suspicionScore: data.suspicionScore,
        suspicionReasons: data.suspicionReasons,
        clientIp: data.clientIp,
      },
      include: checkpointInclude,
    })

    return NextResponse.json({
      ...serializeCheckpoint(checkpoint),
      sessionLabel: CHECKPOINT_SESSION_LABELS[checkpointSession].label,
    })
  } catch (error) {
    console.error('Failed to submit field checkpoint:', error)
    return NextResponse.json({ error: 'Failed to submit checkpoint' }, { status: 500 })
  }
}
