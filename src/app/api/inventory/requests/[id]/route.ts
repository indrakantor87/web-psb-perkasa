import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'

export const runtime = 'nodejs'

type RouteContext = { params: Promise<{ id: string }> }

export async function PATCH(request: Request, { params }: RouteContext) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const { id } = await params
    const requestId = Number(id)
    if (!Number.isInteger(requestId) || requestId <= 0) {
      return NextResponse.json({ error: 'Permintaan tidak ditemukan.' }, { status: 404 })
    }

    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>
    const action = String(body.action ?? '').trim().toLowerCase()
    if (action !== 'process' && action !== 'cancel') {
      return NextResponse.json({ error: 'Aksi tidak dikenali. Gunakan "process" atau "cancel".' }, { status: 400 })
    }

    const existing = await prisma.$queryRaw<Array<{ id: number; itemId: number; quantity: number; status: string }>>`
      SELECT "id", "itemId", "quantity", "status" FROM "inventory_requests" WHERE "id" = ${requestId} LIMIT 1
    `
    if (existing.length === 0) {
      return NextResponse.json({ error: 'Permintaan tidak ditemukan.' }, { status: 404 })
    }
    if (existing[0].status !== 'OPEN') {
      return NextResponse.json({ error: 'Permintaan sudah diproses sebelumnya.' }, { status: 409 })
    }

    const current = existing[0]

    await prisma.$transaction(async (tx) => {
      if (action === 'process') {
        await tx.$executeRaw`
          INSERT INTO "inventory_stock_movements"
            ("itemId", "type", "quantity", "date", "note", "createdById", "createdByName")
          VALUES
            (${current.itemId}, 'OUT', ${current.quantity}, CURRENT_DATE,
             ${`Permintaan barang #${requestId}`}, ${guard.user.id}, ${guard.user.name})
        `
        await tx.$executeRaw`
          UPDATE "inventory_requests"
          SET "status" = 'DONE', "processedById" = ${guard.user.id},
              "processedByName" = ${guard.user.name}, "processedAt" = CURRENT_TIMESTAMP,
              "updatedAt" = CURRENT_TIMESTAMP
          WHERE "id" = ${requestId}
        `
      } else {
        await tx.$executeRaw`
          UPDATE "inventory_requests"
          SET "status" = 'CANCEL', "processedById" = ${guard.user.id},
              "processedByName" = ${guard.user.name}, "processedAt" = CURRENT_TIMESTAMP,
              "updatedAt" = CURRENT_TIMESTAMP
          WHERE "id" = ${requestId}
        `
      }
    })

    return NextResponse.json({ ok: true, status: action === 'process' ? 'DONE' : 'CANCEL' })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memproses permintaan barang.')
  }
}
