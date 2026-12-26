import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getSession } from '@/lib/auth'
import { cache } from '@/lib/cache'
import { ensureOdpTable } from '@/lib/odp-init'
import { ensureMenuMutation } from '@/lib/access-server'

export const runtime = 'nodejs'

function toInt(v: string) {
  const n = Number(v)
  return Number.isFinite(n) ? Math.trunc(n) : NaN
}

function toPort(v: unknown) {
  if (v === null || typeof v === 'undefined' || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && n >= 0 ? Math.trunc(n) : null
}

function toCoord(v: unknown, max: number) {
  if (v === null || typeof v === 'undefined' || v === '') return null
  const n = Number(v)
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null
}

export async function PUT(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  const accessError = ensureMenuMutation(session, 'odp')
  if (accessError) return accessError

  await ensureOdpTable()

  const { id } = await ctx.params
  const popId = toInt(id)
  if (!Number.isFinite(popId) || popId < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const body = await req.json().catch(() => ({}))
  const nama_pop = String(body?.nama_pop ?? '').trim()
  const lokasi = String(body?.lokasi ?? '').trim()
  const kapasitas_port = toPort(body?.kapasitas_port)
  const terpakai_port = toPort(body?.terpakai_port)
  const latitude = toCoord(body?.latitude, 90)
  const longitude = toCoord(body?.longitude, 180)

  if (!nama_pop) return NextResponse.json({ error: 'Nama POP wajib diisi' }, { status: 400 })
  if (kapasitas_port !== null && terpakai_port !== null && terpakai_port > kapasitas_port) {
    return NextResponse.json({ error: 'Terpakai port melebihi kapasitas port' }, { status: 400 })
  }

  const existing = await prisma.$queryRaw<Array<{ nama_pop: string }>>`
    SELECT nama_pop FROM psb_pop WHERE id = ${popId} AND is_active IS NOT FALSE LIMIT 1
  `
  if (!existing[0]) return NextResponse.json({ error: 'POP tidak ditemukan' }, { status: 404 })
  const oldName = existing[0].nama_pop

  const conflict = await prisma.$queryRaw<Array<{ id: number }>>`
    SELECT id
    FROM psb_pop
    WHERE is_active IS NOT FALSE
      AND id <> ${popId}
      AND lower(nama_pop) = lower(${nama_pop})
    LIMIT 1
  `
  if (conflict[0]?.id) return NextResponse.json({ error: 'Nama POP sudah digunakan' }, { status: 400 })

  try {
    const ops = [
      prisma.$executeRaw`
        UPDATE psb_pop
        SET nama_pop = ${nama_pop},
            lokasi = ${lokasi},
            kapasitas_port = ${kapasitas_port},
            terpakai_port = ${terpakai_port},
            latitude = ${latitude},
            longitude = ${longitude},
            updated_at = NOW()
        WHERE id = ${popId} AND is_active IS NOT FALSE
      `,
    ]
    // Ikut ganti wilayah pada ODP agar daftar POP (yang juga mengambil DISTINCT wilayah)
    // tidak menampilkan nama lama setelah rename.
    if (oldName.trim().toLowerCase() !== nama_pop.toLowerCase()) {
      ops.push(prisma.$executeRaw`
        UPDATE psb_odp
        SET wilayah = ${nama_pop}, updated_at = NOW()
        WHERE is_active IS NOT FALSE AND lower(trim(wilayah)) = lower(trim(${oldName}))
      `)
    }
    await prisma.$transaction(ops)
  } catch {
    return NextResponse.json(
      { error: 'Gagal mengganti nama POP. Kemungkinan ada ODP yang bentrok dengan nama POP tujuan.' },
      { status: 400 }
    )
  }

  cache.invalidateByPrefix('odp:')
  return NextResponse.json({ ok: true })
}

export async function DELETE(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  const accessError = ensureMenuMutation(session, 'odp')
  if (accessError) return accessError

  await ensureOdpTable()

  const { id } = await ctx.params
  const popId = toInt(id)
  if (!Number.isFinite(popId) || popId < 1) return NextResponse.json({ error: 'Invalid id' }, { status: 400 })

  const existing = await prisma.$queryRaw<Array<{ nama_pop: string }>>`
    SELECT nama_pop FROM psb_pop WHERE id = ${popId} AND is_active IS NOT FALSE LIMIT 1
  `
  if (!existing[0]) return NextResponse.json({ error: 'POP tidak ditemukan' }, { status: 404 })
  const nama = existing[0].nama_pop

  // Cegah hapus POP yang masih dipakai ODC/ODP aktif agar tidak ada data menggantung.
  // ODP dicek lewat pop_id maupun wilayah, karena daftar POP juga bersumber dari wilayah ODP.
  const usage = await prisma.$queryRaw<Array<{ odc_count: number; odp_count: number }>>`
    SELECT
      (SELECT COUNT(*) FROM psb_odc d WHERE d.pop_id = ${popId} AND d.is_active = TRUE) AS odc_count,
      (SELECT COUNT(*) FROM psb_odp o
        WHERE o.is_active IS NOT FALSE
          AND (o.pop_id = ${popId} OR lower(trim(o.wilayah)) = lower(trim(${nama})))) AS odp_count
  `
  const odcCount = Number(usage[0]?.odc_count ?? 0)
  const odpCount = Number(usage[0]?.odp_count ?? 0)
  if (odcCount > 0 || odpCount > 0) {
    return NextResponse.json(
      { error: `POP tidak bisa dihapus karena masih terhubung ke ${odcCount} ODC dan ${odpCount} ODP. Pindahkan atau hapus aset tersebut dulu.` },
      { status: 400 }
    )
  }

  const count = await prisma.$executeRaw`
    UPDATE psb_pop
    SET is_active = FALSE, updated_at = NOW()
    WHERE id = ${popId} AND is_active IS NOT FALSE
  `
  if (!count) return NextResponse.json({ error: 'POP tidak ditemukan' }, { status: 404 })

  cache.invalidateByPrefix('odp:')
  return NextResponse.json({ ok: true })
}
