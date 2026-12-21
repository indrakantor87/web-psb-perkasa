import { JAKARTA_OFFSET_MS, jakartaDayKey } from '@/lib/jakarta-time'

export const CHECKPOINT_SESSIONS = ['PAGI', 'SORE'] as const
export type CheckpointSession = (typeof CHECKPOINT_SESSIONS)[number]

/** Batas sesi (jam WIB): pagi sebelum 12:00, sore mulai 12:00. */
export const SESSION_MORNING_END_HOUR = 12

export type CheckpointSessionLabel = {
  session: CheckpointSession
  label: string
  timeRange: string
}

export const CHECKPOINT_SESSION_LABELS: Record<CheckpointSession, CheckpointSessionLabel> = {
  PAGI: { session: 'PAGI', label: 'Check Point Pagi', timeRange: 'sebelum 12:00 WIB' },
  SORE: { session: 'SORE', label: 'Check Point Sore', timeRange: 'mulai 12:00 WIB' },
}

/** Jam (0-23) pada zona waktu Asia/Jakarta untuk sebuah instan. */
export function jakartaHour(date: Date): number {
  return new Date(date.getTime() + JAKARTA_OFFSET_MS).getUTCHours()
}

/** Awal hari (00:00 WIB) untuk sebuah instan, disimpan sebagai Date UTC. */
export function jakartaStartOfDay(date: Date): Date {
  const shifted = new Date(date.getTime() + JAKARTA_OFFSET_MS)
  return new Date(
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - JAKARTA_OFFSET_MS
  )
}

/**
 * Mengubah teks tanggal "YYYY-MM-DD" menjadi awal hari WIB.
 * Mengembalikan null bila format tidak valid.
 */
export function jakartaStartOfDayFromKey(value: unknown): Date | null {
  const text = String(value ?? '').trim()
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(Date.UTC(year, month - 1, day) - JAKARTA_OFFSET_MS)
  if (Number.isNaN(date.getTime())) return null

  const shifted = new Date(date.getTime() + JAKARTA_OFFSET_MS)
  if (
    shifted.getUTCFullYear() !== year ||
    shifted.getUTCMonth() !== month - 1 ||
    shifted.getUTCDate() !== day
  ) {
    return null
  }
  return date
}

export function parseCheckpointSession(value: unknown): CheckpointSession | null {
  const normalized = String(value ?? '').trim().toUpperCase()
  return (CHECKPOINT_SESSIONS as readonly string[]).includes(normalized)
    ? (normalized as CheckpointSession)
    : null
}

/** Apakah sesi yang diminta masih dalam jendela waktunya pada instan `at`. */
export function isSessionAllowedAt(session: CheckpointSession, at: Date): boolean {
  const hour = jakartaHour(at)
  return session === 'PAGI' ? hour < SESSION_MORNING_END_HOUR : hour >= SESSION_MORNING_END_HOUR
}

export function sessionWindowError(session: CheckpointSession): string {
  return session === 'PAGI'
    ? 'Check Point Pagi hanya dapat dilakukan sebelum pukul 12:00 WIB.'
    : 'Check Point Sore hanya dapat dilakukan mulai pukul 12:00 WIB.'
}

export function isValidCoordinate(latitude: unknown, longitude: unknown): boolean {
  const lat = Number(latitude)
  const lng = Number(longitude)
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  )
}

/** Kunci tanggal hari ini (YYYY-MM-DD) menurut zona waktu Asia/Jakarta. */
export function jakartaTodayKey(at: Date = new Date()): string {
  return jakartaDayKey(at)
}

/** Tahun & bulan (1-12) saat ini menurut zona waktu Asia/Jakarta. */
export function jakartaNowYearMonth(at: Date = new Date()): { year: number; month: number } {
  const shifted = new Date(at.getTime() + JAKARTA_OFFSET_MS)
  return { year: shifted.getUTCFullYear(), month: shifted.getUTCMonth() + 1 }
}

export type FieldAreaRef = { id: number; name: string }

export type FieldAssignmentDTO = {
  id: number
  date: string
  marketingName: string
  areaPagi: FieldAreaRef | null
  areaSore: FieldAreaRef | null
  notes: string | null
  status: string
}

export type FieldCheckpointDTO = {
  id: number
  assignmentId: number
  marketingName: string
  date: string
  session: CheckpointSession
  checkInAt: string
  latitude: number
  longitude: number
  accuracy: number | null
  area: FieldAreaRef | null
  areaPagi: FieldAreaRef | null
  areaSore: FieldAreaRef | null
  notes: string | null
  hasPhoto: boolean
  photoUrl: string | null
  speed: number | null
  heading: number | null
  suspicionScore: number
  suspicionReasons: string | null
}

export type FieldProspectDTO = {
  id: number
  assignmentId: number
  marketingName: string
  date: string
  session: CheckpointSession
  area: FieldAreaRef | null
  name: string
  phone: string
  address: string
  packageInterest: string | null
  notes: string | null
  createdAt: string
}

// ---------------------------------------------------------------------------
// Guard anti-manipulasi fake GPS
// ---------------------------------------------------------------------------

/**
 * Akurasi terburuk (meter) yang masih diterima. Di atas ini lokasi dianggap
 * tidak andal (bukan lock GPS yang sah) dan submit ditolak.
 */
export const MAX_CHECKPOINT_ACCURACY_M = 3000

/**
 * Kecepatan (km/jam) maksimal yang dianggap wajar untuk perpindahan lokasi
 * check point. Diatas ini dianggap teleport (fake GPS) dan ditolak.
 */
export const MAX_CHECKPOINT_SPEED_KMH = 200

/** Jarak minimal (km) agar perhitungan kecepatan antar-checkpoint bermakna. */
const SPEED_MIN_DISTANCE_KM = 0.05

/** Jeda minimum (detik) antar submit untuk mencegah spam/script. */
export const MIN_CHECKPOINT_INTERVAL_SECONDS = 5

const EARTH_RADIUS_KM = 6371

function toRad(deg: number): number {
  return (deg * Math.PI) / 180
}

/** Jarak great-circle (km) antara dua titik koordinat. */
export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const dLat = toRad(lat2 - lat1)
  const dLng = toRad(lng2 - lng1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)))
}

/**
 * Kecepatan tersirat (km/jam) jika menempuh `distanceKm` dalam `elapsedMs`.
 * Mengembalikan null bila jarak/waktu tidak cukup untuk dihitung.
 */
export function impliedSpeedKmh(distanceKm: number, elapsedMs: number): number | null {
  if (!Number.isFinite(distanceKm) || !Number.isFinite(elapsedMs)) return null
  if (distanceKm < SPEED_MIN_DISTANCE_KM) return null
  const hours = elapsedMs / 3_600_000
  if (hours <= 0) return null
  return distanceKm / hours
}

export type SuspicionInput = {
  accuracy: number | null
  speed: number | null
  /** Kecepatan tersirat terhadap checkpoint sebelumnya (km/jam), bila ada. */
  impliedSpeedKmh: number | null
  /** Jarak (km) antara lokasi GPS dan lokasi dari IP klien, bila ada. */
  ipMismatchKm: number | null
}

export type SuspicionResult = {
  score: number
  reasons: string[]
}

/**
 * Menghitung skor kecurigaan (0-100) beserta alasannya. Skor tinggi tidak
 * otomatis menolak submit; hanya sinyal untuk audit. Penolakan tegas
 * (akurasi terlalu buruk, teleport) ditangani terpisah di route.
 */
export function computeCheckpointSuspicion(input: SuspicionInput): SuspicionResult {
  const reasons: string[] = []
  let score = 0

  const acc = input.accuracy
  if (acc === null || !Number.isFinite(acc)) {
    score += 20
    reasons.push('akurasi tidak tersedia')
  } else if (acc > 1000) {
    score += 15
    reasons.push(`akurasi buruk (${Math.round(acc)} m)`)
  } else if (acc < 2 && (input.speed === null || input.speed === 0)) {
    // Fake GPS sering melaporkan akurasi sempurna (<2 m) tanpa kecepatan.
    score += 25
    reasons.push('akurasi terlalu sempurna tanpa gerakan')
  }

  if (input.impliedSpeedKmh !== null && input.impliedSpeedKmh > MAX_CHECKPOINT_SPEED_KMH) {
    score += 60
    reasons.push(`perpindahan tak wajar (${Math.round(input.impliedSpeedKmh)} km/jam)`)
  }

  if (input.ipMismatchKm !== null && input.ipMismatchKm > 100) {
    score += 40
    reasons.push(`selisih lokasi GPS & IP ${Math.round(input.ipMismatchKm)} km`)
  }

  return { score: Math.min(100, score), reasons }
}

