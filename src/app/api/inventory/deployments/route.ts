import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import {
  INVENTORY_DEPLOYMENT_STATUS_LABELS,
  normalizeInventoryRow,
  parseInventoryDeploymentInput,
} from '@/lib/inventory'

export const runtime = 'nodejs'

type DeploymentRow = {
  id: number
  itemId: number
  itemCode: string | null
  itemName: string | null
  unit: string | null
  inventoryNo: string
  status: string
  currentHolder: string
  currentLocation: string
  latitude: number | null
  longitude: number | null
  deployedToRef: string
  notes: string
  createdAt: string
  updatedAt: string
}

const DEPLOYMENT_NUMBER_KEYS = ['id', 'itemId', 'latitude', 'longitude'] as const

export async function GET(request: Request) {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const params = new URL(request.url).searchParams
    const status = params.get('status')?.trim().toUpperCase() || ''
    const search = params.get('search')?.trim() || ''
    const itemIdParam = Number(params.get('itemId'))
    const hasItemFilter = Number.isInteger(itemIdParam) && itemIdParam > 0
    const limitParam = Number(params.get('limit'))
    // Batas tampil default 500; bisa dinaikkan (maks 5000) untuk keperluan cetak massal.
    const limit = Number.isInteger(limitParam) && limitParam > 0 ? Math.min(limitParam, 5000) : 500

    // Hanya tampilkan unit milik barang yang masih bertanda "Perlu Tracking".
    const conditions: string[] = ['i."needsTracking" = true']
    const conditionParams: unknown[] = []

    if (status) {
      conditions.push(`d."status" = $${conditionParams.length + 1}`)
      conditionParams.push(status)
    }
    if (hasItemFilter) {
      conditions.push(`d."itemId" = $${conditionParams.length + 1}`)
      conditionParams.push(itemIdParam)
    }
    if (search) {
      conditions.push(`(LOWER(d."inventoryNo") LIKE $${conditionParams.length + 1} OR LOWER(d."currentHolder") LIKE $${conditionParams.length + 1} OR LOWER(i."name") LIKE $${conditionParams.length + 1})`)
      conditionParams.push(`%${search.toLowerCase()}%`)
    }

    const whereClause = conditions.join(' AND ')
    const rows = await prisma.$queryRawUnsafe<DeploymentRow[]>(`
      SELECT d."id", d."itemId", i."code" AS "itemCode", i."name" AS "itemName", i."unit",
        d."inventoryNo", d."status", d."currentHolder", d."currentLocation",
        d."latitude", d."longitude", d."deployedToRef", d."notes",
        to_char(d."createdAt", 'YYYY-MM-DD HH24:MI') AS "createdAt",
        to_char(d."updatedAt", 'YYYY-MM-DD HH24:MI') AS "updatedAt"
      FROM "inventory_deployments" d
      JOIN "inventory_items" i ON i."id" = d."itemId"
      WHERE ${whereClause}
      ORDER BY d."updatedAt" DESC, d."id" DESC
      LIMIT ${limit}
    `, ...conditionParams)

    return NextResponse.json(
      rows.map((row) => ({
        ...normalizeInventoryRow(row, DEPLOYMENT_NUMBER_KEYS),
        statusLabel: INVENTORY_DEPLOYMENT_STATUS_LABELS[row.status as keyof typeof INVENTORY_DEPLOYMENT_STATUS_LABELS] ?? row.status,
      }))
    )
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat data tracking barang.')
  }
}

export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const payload = parseInventoryDeploymentInput(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json({ error: 'Data tracking barang tidak valid.' }, { status: 400 })
    }

    const item = await prisma.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "inventory_items" WHERE "id" = ${payload.itemId} LIMIT 1
    `
    if (item.length === 0) {
      return NextResponse.json({ error: 'Barang tidak ditemukan.' }, { status: 404 })
    }

    // Cek duplikat nomor inventory jika diisi.
    if (payload.inventoryNo) {
      const duplicate = await prisma.$queryRaw<Array<{ id: number }>>`
        SELECT "id" FROM "inventory_deployments"
        WHERE LOWER("inventoryNo") = LOWER(${payload.inventoryNo})
        LIMIT 1
      `
      if (duplicate.length > 0) {
        return NextResponse.json({ error: 'Nomor inventory sudah digunakan.' }, { status: 409 })
      }
    }

    const created = await prisma.$queryRaw<Array<{ id: number }>>`
      INSERT INTO "inventory_deployments"
        ("itemId", "inventoryNo", "status", "currentHolder", "currentLocation",
         "latitude", "longitude", "deployedToRef", "notes")
      VALUES
        (${payload.itemId}, ${payload.inventoryNo}, ${payload.status},
         ${payload.currentHolder}, ${payload.currentLocation},
         ${payload.latitude}, ${payload.longitude},
         ${payload.deployedToRef}, ${payload.notes})
      RETURNING "id"
    `

    // Catat log awal.
    await prisma.$executeRaw`
      INSERT INTO "inventory_deployment_logs"
        ("deploymentId", "status", "holder", "location", "latitude", "longitude", "note", "createdByName")
      VALUES
        (${created[0].id}, ${payload.status}, ${payload.currentHolder},
         ${payload.currentLocation}, ${payload.latitude}, ${payload.longitude},
         ${payload.notes || 'Unit didaftarkan.'}, ${guard.user.name})
    `

    return NextResponse.json({ id: created[0].id, ...payload }, { status: 201 })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menyimpan tracking barang.')
  }
}
