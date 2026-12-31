export const REDAMAN_MIN_DBM = -40
export const REDAMAN_MAX_DBM = 0

export type CloseMeasurements = {
  redaman: number
  // Titik lokasi GPS kini opsional (dihapus dari form close). Tetap didukung
  // bila dikirim klien lama, namun disimpan sebagai null demi kompatibilitas skema.
  closeLat: number | null
  closeLng: number | null
}

export type CloseMeasurementsResult =
  | { ok: true; value: CloseMeasurements }
  | { ok: false; error: string }

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (!trimmed) return null
    const parsed = Number(trimmed)
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}

export function parseRedamanDbm(value: unknown): number | null {
  const n = toFiniteNumber(value)
  if (n === null) return null
  if (n < REDAMAN_MIN_DBM || n > REDAMAN_MAX_DBM) return null
  return n
}

export function parseLatitude(value: unknown): number | null {
  const n = toFiniteNumber(value)
  if (n === null) return null
  if (n < -90 || n > 90) return null
  return n
}

export function parseLongitude(value: unknown): number | null {
  const n = toFiniteNumber(value)
  if (n === null) return null
  if (n < -180 || n > 180) return null
  return n
}

function isBlank(value: unknown) {
  if (value === null || value === undefined) return true
  return typeof value === 'string' && value.trim() === ''
}

export function validateCloseMeasurements(input: {
  redaman: unknown
  closeLat?: unknown
  closeLng?: unknown
}): CloseMeasurementsResult {
  const redaman = parseRedamanDbm(input.redaman)
  if (redaman === null) {
    return { ok: false, error: `Redaman optik wajib diisi (${REDAMAN_MIN_DBM} s/d ${REDAMAN_MAX_DBM} dBm)` }
  }

  // Titik lokasi GPS opsional: kosong/absen diterima sebagai null.
  let closeLat: number | null = null
  if (!isBlank(input.closeLat)) {
    closeLat = parseLatitude(input.closeLat)
    if (closeLat === null) return { ok: false, error: 'Titik lokasi (latitude) tidak valid' }
  }

  let closeLng: number | null = null
  if (!isBlank(input.closeLng)) {
    closeLng = parseLongitude(input.closeLng)
    if (closeLng === null) return { ok: false, error: 'Titik lokasi (longitude) tidak valid' }
  }

  return { ok: true, value: { redaman, closeLat, closeLng } }
}
