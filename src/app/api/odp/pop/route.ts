import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { cache } from '@/lib/cache'
import { Prisma } from '@prisma/client'
import { ensureOdpTable } from '@/lib/odp-init'
import { ensureMenuAccess, ensureMenuMutation } from '@/lib/access-server'

export const runtime = 'nodejs'

const POP_CACHE_KEY = 'odp:popList'
const POP_CACHE_TTL = 60_000

type PopRow = {
  id: number
  nama_pop: string
  lokasi: string
  kapasitas_port: number | null
  terpakai_port: number | null
  latitude: number | null
  longitude: number | null
}

export async function GET() {
  const session = await getSession().catch(() => null)
  const accessError = ensureMenuAccess(session, 'odp')
  if (accessError) return accessError

  try {
    await ensureOdpTable()

    const cached = cache.get<PopRow[]>(POP_CACHE_KEY)
    if (cached) {
      return NextResponse.json(cached, { headers: { 'X-Cache': 'HIT' } })
    }

    let rows: PopRow[] = []

    // Coba query dengan filter is_active (yang sudah ditambahkan ensureOdpTable).
    try {
      rows = await prisma.$queryRaw<PopRow[]>`
        SELECT id, nama_pop, lokasi, kapasitas_port, terpakai_port, latitude, longitude
        FROM psb_pop
        WHERE is_active IS NOT FALSE
        ORDER BY nama_pop ASC
      `
    } catch {
      // Fallback: jika kolom is_active belum ada, ambil semua tanpa filter.
      rows = await prisma.$queryRaw<PopRow[]>`
        SELECT id, nama_pop, lokasi, kapasitas_port, terpakai_port, latitude, longitude
        FROM psb_pop
        ORDER BY nama_pop ASC
      `
    }

    // Fallback: jika psb_pop kosong, auto-populate dari DISTINCT wilayah di psb_odp.
    // Tabel utama menampilkan "POP" dari psb_odp.wilayah, sehingga nama POP yang
    // valid sudah tersedia di sana dan bisa dijadikan master POP.
    if (rows.length === 0) {
      const wilayahRows = await prisma.$queryRaw<Array<{ wilayah: string }>>`
        SELECT DISTINCT o.wilayah
        FROM psb_odp o
        WHERE o.is_active IS NOT FALSE
          AND o.wilayah IS NOT NULL
          AND o.wilayah <> ''
        ORDER BY o.wilayah ASC
      `
      if (wilayahRows.length > 0) {
        for (const w of wilayahRows) {
          const nama = String(w.wilayah).trim()
          if (!nama) continue
          await prisma.$executeRaw(Prisma.sql`
            INSERT INTO psb_pop (nama_pop, lokasi, is_active, created_at, updated_at)
            VALUES (${nama}, '', TRUE, NOW(), NOW())
            ON CONFLICT (lower(nama_pop)) WHERE is_active = TRUE
            DO NOTHING
          `)
        }
        // Ambil ulang setelah insert.
        rows = await prisma.$queryRaw<PopRow[]>`
          SELECT id, nama_pop, lokasi, kapasitas_port, terpakai_port, latitude, longitude
          FROM psb_pop
          WHERE is_active IS NOT FALSE
          ORDER BY nama_pop ASC
        `
        cache.invalidateByPrefix('odp:')
      }
    }

    // Fallback terakhir: jika psb_pop tetap kosong tapi ada ODC yang merujuk pop_id,
    // tampilkan placeholder agar dropdown tidak kosong.
    if (rows.length === 0) {
      const fromOdc = await prisma.$queryRaw<PopRow[]>`
        SELECT DISTINCT
          d.pop_id AS id,
          ('POP ' || d.pop_id) AS nama_pop,
          '' AS lokasi,
          NULL::int AS kapasitas_port,
          NULL::int AS terpakai_port,
          NULL::double precision AS latitude,
          NULL::double precision AS longitude
        FROM psb_odc d
        WHERE d.pop_id IS NOT NULL
        ORDER BY d.pop_id ASC
      `
      if (fromOdc.length > 0) rows = fromOdc
    }

    // Hanya cache bila ada isinya, agar fallback auto-populate tetap berjalan saat tabel masih kosong.
    if (rows.length > 0) cache.set(POP_CACHE_KEY, rows, POP_CACHE_TTL)
    return NextResponse.json(rows, { headers: { 'X-Cache': 'MISS' } })
  } catch (e) {
    console.error('[api/odp/pop] GET error:', e)
    return NextResponse.json({ error: 'DB error' }, { status: 500 })
  }
}

export async function POST(req: Request) {
  const session = await getSession()
  const accessError = ensureMenuMutation(session, 'odp')
  if (accessError) return accessError

  await ensureOdpTable()

  const body = await req.json().catch(() => ({}))
  const nama_pop = String(body?.nama_pop ?? '').trim()
  const lokasi = String(body?.lokasi ?? '').trim()
  const toPort = (v: unknown) => {
    if (v === null || typeof v === 'undefined' || v === '') return null
    const n = Number(v)
    return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null
  }
  const kapasitas_port = toPort(body?.kapasitas_port)
  const terpakai_port = toPort(body?.terpakai_port)
  const toCoord = (v: unknown, max: number) => {
    if (v === null || typeof v === 'undefined' || v === '') return null
    const n = Number(v)
    return Number.isFinite(n) && Math.abs(n) <= max ? n : null
  }
  const latitude = toCoord(body?.latitude, 90)
  const longitude = toCoord(body?.longitude, 180)

  if (!nama_pop) return NextResponse.json({ error: 'Nama POP wajib diisi' }, { status: 400 })
  if (kapasitas_port !== null && terpakai_port !== null && terpakai_port > kapasitas_port) {
    return NextResponse.json({ error: 'Terpakai port melebihi kapasitas port' }, { status: 400 })
  }

  try {
    await prisma.$executeRaw(Prisma.sql`
      INSERT INTO psb_pop (nama_pop, lokasi, kapasitas_port, terpakai_port, latitude, longitude, is_active, created_at, updated_at)
      VALUES (${nama_pop}, ${lokasi}, ${kapasitas_port}, ${terpakai_port}, ${latitude}, ${longitude}, TRUE, NOW(), NOW())
      ON CONFLICT (lower(nama_pop)) WHERE is_active = TRUE
      DO UPDATE SET
        lokasi = EXCLUDED.lokasi,
        kapasitas_port = EXCLUDED.kapasitas_port,
        terpakai_port = EXCLUDED.terpakai_port,
        latitude = EXCLUDED.latitude,
        longitude = EXCLUDED.longitude,
        updated_at = NOW()
    `)
    cache.invalidateByPrefix('odp:')
    return NextResponse.json({ message: 'POP created' }, { status: 201 })
  } catch {
    return NextResponse.json({ error: 'Gagal menyimpan POP' }, { status: 500 })
  }
}
