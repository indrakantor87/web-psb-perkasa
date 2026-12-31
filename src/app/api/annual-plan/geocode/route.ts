import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuAccess, ensureMenuMutation } from '@/lib/access-server'
import { listAnnualPlanDesaCoords, updateAnnualPlanDesaCoord } from '@/lib/annual-plan-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

// Bounding box Kabupaten Pati (Jawa Tengah) — dipakai untuk menolak hasil
// geocoding yang meleset jauh (mis. nama desa yang sama di provinsi lain).
const PATI_BOUNDS = { minLat: -7.6, maxLat: -6.2, minLng: 110.4, maxLng: 111.6 }
const NOMINATIM_DELAY_MS = 1100

type NominatimResult = { lat: string; lon: string; display_name?: string }

function isInPati(lat: number, lng: number): boolean {
  return lat >= PATI_BOUNDS.minLat && lat <= PATI_BOUNDS.maxLat && lng >= PATI_BOUNDS.minLng && lng <= PATI_BOUNDS.maxLng
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function searchNominatim(query: string): Promise<{ latitude: number; longitude: number; label: string } | null> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 9000)
  try {
    const url =
      'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=id&accept-language=id&addressdetails=1&q=' +
      encodeURIComponent(query)
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { 'User-Agent': 'web-psb-perkasa/1.0 (annual-plan-geocode)' },
    })
    if (!res.ok) return null
    const data = (await res.json()) as NominatimResult[]
    const first = Array.isArray(data) ? data[0] : null
    if (!first) return null
    const latitude = Number(first.lat)
    const longitude = Number(first.lon)
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
    // Tolak hasil yang berada di luar wilayah Kabupaten Pati.
    if (!isInPati(latitude, longitude)) return null
    return { latitude, longitude, label: String(first.display_name ?? query) }
  } catch {
    return null
  } finally {
    clearTimeout(timeout)
  }
}

/** Cari koordinat desa: coba "Desa, Kecamatan" lalu fallback ke "Kecamatan". */
async function geocodeDesa(
  namaDesa: string,
  kecamatan: string
): Promise<{ latitude: number; longitude: number; label: string } | null> {
  const desa = namaDesa.trim()
  const kec = kecamatan.trim()
  const candidates: string[] = []
  if (desa && kec) candidates.push(`${desa}, ${kec}, Kabupaten Pati, Jawa Tengah, Indonesia`)
  if (desa) candidates.push(`${desa}, Kabupaten Pati, Jawa Tengah, Indonesia`)
  if (kec) candidates.push(`${kec}, Kabupaten Pati, Jawa Tengah, Indonesia`)

  for (const query of candidates) {
    const result = await searchNominatim(query)
    if (result) return result
    await sleep(NOMINATIM_DELAY_MS)
  }
  return null
}

export async function POST(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuAccess(session, 'annual-plan')
  if (accessError) return accessError

  let body: {
    year?: number
    id?: number
    kecamatan?: string
    namaDesa?: string
    all?: boolean
    overwrite?: boolean
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Body JSON tidak valid' }, { status: 400 })
  }

  const year = Number.isFinite(Number(body?.year)) && Number(body.year) > 2000
    ? Math.trunc(Number(body.year))
    : new Date().getFullYear()

  const kecamatan = String(body?.kecamatan ?? '').trim()
  const namaDesa = String(body?.namaDesa ?? '').trim()
  const id = body?.id ? Math.trunc(Number(body.id)) : 0

  // Mode pratinjau: hanya mencari koordinat tanpa menyimpan (untuk form manual).
  if (!id && !body?.all) {
    if (!namaDesa && !kecamatan) {
      return NextResponse.json({ error: 'Nama desa atau kecamatan wajib diisi' }, { status: 400 })
    }
    const found = await geocodeDesa(namaDesa, kecamatan)
    if (!found) {
      return NextResponse.json({ error: 'Koordinat tidak ditemukan. Isi manual atau geser marker di peta.' }, { status: 404 })
    }
    return NextResponse.json({ latitude: found.latitude, longitude: found.longitude, label: found.label })
  }

  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  // Mode satu desa: geocode berdasarkan id lalu simpan.
  if (id > 0) {
    const rows = await listAnnualPlanDesaCoords(year)
    const target = rows.find((row) => row.id === id)
    if (!target) {
      return NextResponse.json({ error: 'Data desa tidak ditemukan' }, { status: 404 })
    }
    const found = await geocodeDesa(target.namaDesa, target.kecamatan)
    if (!found) {
      return NextResponse.json({ error: 'Koordinat tidak ditemukan untuk desa ini.' }, { status: 404 })
    }
    await updateAnnualPlanDesaCoord(year, id, found.latitude, found.longitude)
    return NextResponse.json({ ok: true, id, latitude: found.latitude, longitude: found.longitude })
  }

  // Mode massal: geocode seluruh desa pada tahun terkait.
  const overwrite = Boolean(body?.overwrite)
  const rows = await listAnnualPlanDesaCoords(year)
  const targets = rows.filter((row) => overwrite || row.latitude === null || row.longitude === null)

  let updated = 0
  let failed = 0
  for (const row of targets) {
    const found = await geocodeDesa(row.namaDesa, row.kecamatan)
    if (found) {
      await updateAnnualPlanDesaCoord(year, row.id, found.latitude, found.longitude)
      updated += 1
    } else {
      failed += 1
    }
    await sleep(NOMINATIM_DELAY_MS)
  }

  return NextResponse.json({ ok: true, total: rows.length, processed: targets.length, updated, failed })
}
