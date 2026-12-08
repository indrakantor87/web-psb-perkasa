import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import {
  INVENTORY_DEPLOYMENT_STATUS_LABELS,
  normalizeInventoryRow,
  parseInventoryDeploymentStatusUpdate,
} from '@/lib/inventory'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

type DeploymentDetailRow = {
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

type DeploymentLogRow = {
  id: number
  status: string
  holder: string
  location: string
  latitude: number | null
  longitude: number | null
  note: string
  createdByName: string | null
  createdAt: string
}

const DEPLOYMENT_NUMBER_KEYS = ['id', 'itemId', 'latitude', 'longitude'] as const
const LOG_NUMBER_KEYS = ['id', 'latitude', 'longitude'] as const

export async function GET(_request: Request, { params }: RouteContext) {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const { id } = await params
    const deploymentId = Number(id)
    if (!Number.isInteger(deploymentId) || deploymentId <= 0) {
      return NextResponse.json({ error: 'Data tracking tidak ditemukan.' }, { status: 404 })
    }

    const rows = await prisma.$queryRaw<DeploymentDetailRow[]>`
      SELECT d."id", d."itemId", i."code" AS "itemCode", i."name" AS "itemName", i."unit",
        d."inventoryNo", d."status", d."currentHolder", d."currentLocation",
        d."latitude", d."longitude", d."deployedToRef", d."notes",
        to_char(d."createdAt", 'YYYY-MM-DD HH24:MI') AS "createdAt",
        to_char(d."updatedAt", 'YYYY-MM-DD HH24:MI') AS "updatedAt"
      FROM "inventory_deployments" d
      JOIN "inventory_items" i ON i."id" = d."itemId"
      WHERE d."id" = ${deploymentId}
      LIMIT 1
    `
    if (rows.length === 0) {
      return NextResponse.json({ error: 'Data tracking tidak ditemukan.' }, { status: 404 })
    }

    const logs = await prisma.$queryRaw<DeploymentLogRow[]>`
      SELECT "id", "status", "holder", "location", "latitude", "longitude",
        "note", "createdByName",
        to_char("createdAt", 'YYYY-MM-DD HH24:MI') AS "createdAt"
      FROM "inventory_deployment_logs"
      WHERE "deploymentId" = ${deploymentId}
      ORDER BY "createdAt" DESC, "id" DESC
    `

    const detail = normalizeInventoryRow(rows[0], DEPLOYMENT_NUMBER_KEYS)
    return NextResponse.json({
      ...detail,
      statusLabel: INVENTORY_DEPLOYMENT_STATUS_LABELS[detail.status as keyof typeof INVENTORY_DEPLOYMENT_STATUS_LABELS] ?? detail.status,
      logs: logs.map((log) => ({
        ...normalizeInventoryRow(log, LOG_NUMBER_KEYS),
        statusLabel: INVENTORY_DEPLOYMENT_STATUS_LABELS[log.status as keyof typeof INVENTORY_DEPLOYMENT_STATUS_LABELS] ?? log.status,
      })),
    })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat detail tracking barang.')
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const { id } = await params
    const deploymentId = Number(id)
    if (!Number.isInteger(deploymentId) || deploymentId <= 0) {
      return NextResponse.json({ error: 'Data tracking tidak ditemukan.' }, { status: 404 })
    }

    const payload = parseInventoryDeploymentStatusUpdate(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json({ error: 'Update status tidak valid.' }, { status: 400 })
    }

    const updated = await prisma.$queryRaw<Array<{ id: number }>>`
      UPDATE "inventory_deployments"
      SET "status" = ${payload.status},
          "currentHolder" = ${payload.holder},
          "currentLocation" = ${payload.location},
          "latitude" = ${payload.latitude},
          "longitude" = ${payload.longitude},
          "updatedAt" = CURRENT_TIMESTAMP
      WHERE "id" = ${deploymentId}
      RETURNING "id"
    `
    if (updated.length === 0) {
      return NextResponse.json({ error: 'Data tracking tidak ditemukan.' }, { status: 404 })
    }

    await prisma.$executeRaw`
      INSERT INTO "inventory_deployment_logs"
        ("deploymentId", "status", "holder", "location", "latitude", "longitude", "note", "createdByName")
      VALUES
        (${deploymentId}, ${payload.status}, ${payload.holder}, ${payload.location},
         ${payload.latitude}, ${payload.longitude}, ${payload.note}, ${guard.user.name})
    `

    return NextResponse.json({ ok: true })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memperbarui status tracking.')
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const { id } = await params
    const deploymentId = Number(id)
    if (!Number.isInteger(deploymentId) || deploymentId <= 0) {
      return NextResponse.json({ error: 'Data tracking tidak ditemukan.' }, { status: 404 })
    }

    const deleted = await prisma.$queryRaw<Array<{ id: number }>>`
      DELETE FROM "inventory_deployments" WHERE "id" = ${deploymentId} RETURNING "id"
    `
    if (deleted.length === 0) {
      return NextResponse.json({ error: 'Data tracking tidak ditemukan.' }, { status: 404 })
    }

    return NextResponse.json({ ok: true })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menghapus data tracking.')
  }
}
