import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { ensureInventoryAssetsSchemaOnce } from '@/lib/inventory-assets-schema'

export const runtime = 'nodejs'

type AssetType = 'ODC' | 'ODP' | 'TIANG'

type InventoryAsset = {
  type: AssetType
  id: number
  source: 'existing' | 'pole'
  code: string
  name: string
  address: string
  latitude: number | null
  longitude: number | null
  capacity: number | null
  used: number | null
  status: string | null
  popId: number | null
  popName: string | null
  parentOdcId?: number | null
  parentOdpId?: number | null
}

const ALLOWED_PAGE_SIZES = [25, 50, 100]

function normalizePoleInput(body: Record<string, unknown>) {
  const name = String(body.name ?? '').trim()
  if (!name) return null
  const code = String(body.code ?? '').trim()
  const address = String(body.address ?? '').trim()
  const status = String(body.status ?? 'Tegak').trim() || 'Tegak'
  const notes = String(body.notes ?? '').trim()
  const popId = body.popId === '' || body.popId === null || body.popId === undefined ? null : Number(body.popId)
  const latitude =
    body.latitude === '' || body.latitude === null || body.latitude === undefined
      ? null
      : Number(body.latitude)
  const longitude =
    body.longitude === '' || body.longitude === null || body.longitude === undefined
      ? null
      : Number(body.longitude)
  if (latitude !== null && !Number.isFinite(latitude)) return null
  if (longitude !== null && !Number.isFinite(longitude)) return null
  return { code, name, address, latitude, longitude, status, notes, popId }
}

export async function GET(request: Request) {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    await ensureInventoryAssetsSchemaOnce()
    const { searchParams } = new URL(request.url)
    const typeFilter = (searchParams.get('type') || 'all').toUpperCase()
    const popIdRaw = searchParams.get('pop')
    const popFilter = popIdRaw && popIdRaw !== 'all' ? Number(popIdRaw) : null
    const page = Math.max(1, Number(searchParams.get('page')) || 1)
    const pageSizeRaw = Number(searchParams.get('pageSize')) || 25
    const pageSize = ALLOWED_PAGE_SIZES.includes(pageSizeRaw) ? pageSizeRaw : 25

    const popRows = await prisma.$queryRaw<Array<{ id: number; nama_pop: string }>>`
      SELECT id, nama_pop FROM psb_pop WHERE is_active = TRUE ORDER BY nama_pop ASC
    `

    const odcRows = await prisma.$queryRaw<Array<{
      id: number
      nama_odc: string
      lokasi: string | null
      latitude: number | null
      longitude: number | null
      pop_id: number | null
      pop_nama: string | null
    }>>`
      SELECT o.id, o.nama_odc, o.lokasi, o.latitude, o.longitude, o.pop_id, p.nama_pop AS pop_nama
      FROM psb_odc o
      LEFT JOIN psb_pop p ON p.id = o.pop_id
      WHERE o.is_active = TRUE
    `

    const odpRows = await prisma.$queryRaw<Array<{
      id: number
      nama_odp: string
      wilayah: string
      lokasi: string
      kapasitas: number
      terpakai: number
      status_tiang: string | null
      latitude: number | null
      longitude: number | null
      odc_id: number | null
      pop_id: number | null
      pop_nama: string | null
    }>>`
      SELECT o.id, o.nama_odp, o.wilayah, o.lokasi, o.kapasitas, o.terpakai, o.status_tiang,
        o.latitude, o.longitude, o.odc_id, o.pop_id, p.nama_pop AS pop_nama
      FROM psb_odp o
      LEFT JOIN psb_pop p ON p.id = o.pop_id
      WHERE o.is_active = TRUE
    `

    const poleRows = await prisma.$queryRaw<Array<{
      id: number
      code: string
      name: string
      address: string
      latitude: number | null
      longitude: number | null
      status: string
      pop_id: number | null
      pop_nama: string | null
    }>>`
      SELECT pole.id, pole.code, pole.name, pole.address, pole.latitude, pole.longitude, pole.status,
        pole.pop_id, p.nama_pop AS pop_nama
      FROM "inventory_poles" pole
      LEFT JOIN psb_pop p ON p.id = pole.pop_id
      ORDER BY pole.id DESC
    `

    const assets: InventoryAsset[] = []

    if (typeFilter === 'ALL' || typeFilter === 'ODC') {
      for (const row of odcRows) {
        if (popFilter !== null && row.pop_id !== popFilter) continue
        assets.push({
          type: 'ODC',
          id: row.id,
          source: 'existing',
          code: `ODC-${row.id}`,
          name: row.nama_odc,
          address: row.lokasi ?? '',
          latitude: row.latitude,
          longitude: row.longitude,
          capacity: null,
          used: null,
          status: null,
          popId: row.pop_id,
          popName: row.pop_nama,
        })
      }
    }

    if (typeFilter === 'ALL' || typeFilter === 'ODP') {
      for (const row of odpRows) {
        if (popFilter !== null && row.pop_id !== popFilter) continue
        assets.push({
          type: 'ODP',
          id: row.id,
          source: 'existing',
          code: `ODP-${row.id}`,
          name: row.nama_odp,
          address: `${row.wilayah} - ${row.lokasi}`,
          latitude: row.latitude,
          longitude: row.longitude,
          capacity: row.kapasitas,
          used: row.terpakai,
          status: row.status_tiang,
          popId: row.pop_id,
          popName: row.pop_nama,
          parentOdcId: row.odc_id,
        })
      }
    }

    if (typeFilter === 'ALL' || typeFilter === 'TIANG') {
      // Tiang milik Perkasa berasal dari ODP dengan status_tiang = 'Perkasa'.
      // ODP yang 'Numpang' atau 'n/a' tidak dihitung sebagai aset tiang Perkasa.
      for (const row of odpRows) {
        if (row.status_tiang !== 'Perkasa') continue
        if (popFilter !== null && row.pop_id !== popFilter) continue
        assets.push({
          type: 'TIANG',
          id: row.id,
          source: 'existing',
          code: `TIANG-ODP-${row.id}`,
          name: `Tiang ${row.nama_odp}`,
          address: `${row.wilayah} - ${row.lokasi}`,
          latitude: row.latitude,
          longitude: row.longitude,
          capacity: null,
          used: null,
          status: row.status_tiang,
          popId: row.pop_id,
          popName: row.pop_nama,
          parentOdpId: row.id,
        })
      }
      for (const row of poleRows) {
        if (popFilter !== null && row.pop_id !== popFilter) continue
        assets.push({
          type: 'TIANG',
          id: row.id,
          source: 'pole',
          code: row.code || `POLE-${row.id}`,
          name: row.name,
          address: row.address,
          latitude: row.latitude,
          longitude: row.longitude,
          capacity: null,
          used: null,
          status: row.status,
          popId: row.pop_id,
          popName: row.pop_nama,
        })
      }
    }

    const total = assets.length
    const totalPages = Math.max(1, Math.ceil(total / pageSize))
    const safePage = Math.min(page, totalPages)
    const start = (safePage - 1) * pageSize
    const pageItems = assets.slice(start, start + pageSize)

    const totals = {
      odc: assets.filter((a) => a.type === 'ODC').length,
      odp: assets.filter((a) => a.type === 'ODP').length,
      tiang: assets.filter((a) => a.type === 'TIANG').length,
      noCoord: assets.filter((a) => a.latitude === null).length,
    }

    return NextResponse.json({
      assets: pageItems,
      pops: popRows.map((p) => ({ id: p.id, name: p.nama_pop })),
      totals,
      pagination: {
        page: safePage,
        pageSize,
        total,
        totalPages,
        hasPrev: safePage > 1,
        hasNext: safePage < totalPages,
      },
    })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat data asset jaringan.')
  }
}

export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    await ensureInventoryAssetsSchemaOnce()
    const body = await request.json().catch(() => ({}))
    const input = normalizePoleInput(body)
    if (!input) {
      return NextResponse.json({ error: 'Nama tiang wajib diisi dan koordinat harus angka valid.' }, { status: 400 })
    }

    const created = await prisma.$queryRaw<Array<{ id: number }>>`
      INSERT INTO "inventory_poles" ("code", "name", "address", "latitude", "longitude", "status", "notes", "pop_id")
      VALUES (${input.code}, ${input.name}, ${input.address}, ${input.latitude}, ${input.longitude}, ${input.status}, ${input.notes}, ${input.popId})
      RETURNING "id"
    `
    return NextResponse.json({ id: created[0]?.id, message: 'Tiang berhasil ditambahkan.' })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menambahkan tiang.')
  }
}

export async function PATCH(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    await ensureInventoryAssetsSchemaOnce()
    const { searchParams } = new URL(request.url)
    const id = Number(searchParams.get('id'))
    if (!id) return NextResponse.json({ error: 'ID tiang tidak valid.' }, { status: 400 })

    const body = await request.json().catch(() => ({}))
    const input = normalizePoleInput(body)
    if (!input) {
      return NextResponse.json({ error: 'Nama tiang wajib diisi dan koordinat harus angka valid.' }, { status: 400 })
    }

    await prisma.$executeRawUnsafe(`
      UPDATE "inventory_poles"
      SET "code" = $1, "name" = $2, "address" = $3, "latitude" = $4, "longitude" = $5, "status" = $6, "notes" = $7, "pop_id" = $8, "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = $9
    `, input.code, input.name, input.address, input.latitude, input.longitude, input.status, input.notes, input.popId, id)

    return NextResponse.json({ message: 'Tiang berhasil diperbarui.' })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memperbarui tiang.')
  }
}

export async function DELETE(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    await ensureInventoryAssetsSchemaOnce()
    const { searchParams } = new URL(request.url)
    const id = Number(searchParams.get('id'))
    if (!id) return NextResponse.json({ error: 'ID tiang tidak valid.' }, { status: 400 })

    await prisma.$executeRawUnsafe(`DELETE FROM "inventory_poles" WHERE "id" = $1`, id)
    return NextResponse.json({ message: 'Tiang berhasil dihapus.' })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menghapus tiang.')
  }
}
