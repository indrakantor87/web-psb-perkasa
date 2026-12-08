import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { INVENTORY_LIST_LIMIT, normalizeInventoryRow, parseInventoryMovementInput } from '@/lib/inventory'

export const runtime = 'nodejs'

type MovementRow = {
  id: number
  itemId: number
  itemCode: string | null
  itemName: string | null
  unit: string | null
  type: string
  quantity: number
  date: string
  code: string
  partyName: string
  note: string
  createdByName: string | null
  createdAt: string
}

const MOVEMENT_NUMBER_KEYS = ['id', 'itemId', 'quantity'] as const

export async function GET(request: Request) {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  try {
    const params = new URL(request.url).searchParams
    const itemIdParam = Number(params.get('itemId'))
    const hasItemFilter = Number.isInteger(itemIdParam) && itemIdParam > 0

    const rows = hasItemFilter
      ? await prisma.$queryRaw<MovementRow[]>`
          SELECT m."id", m."itemId", i."code" AS "itemCode", i."name" AS "itemName", i."unit",
            m."type", m."quantity", to_char(m."date", 'YYYY-MM-DD') AS "date",
            m."code", m."partyName", m."note", m."createdByName",
            to_char(m."createdAt", 'YYYY-MM-DD HH24:MI') AS "createdAt"
          FROM "inventory_stock_movements" m
          JOIN "inventory_items" i ON i."id" = m."itemId"
          WHERE m."itemId" = ${itemIdParam}
          ORDER BY m."date" DESC, m."id" DESC
          LIMIT ${INVENTORY_LIST_LIMIT}
        `
      : await prisma.$queryRaw<MovementRow[]>`
          SELECT m."id", m."itemId", i."code" AS "itemCode", i."name" AS "itemName", i."unit",
            m."type", m."quantity", to_char(m."date", 'YYYY-MM-DD') AS "date",
            m."code", m."partyName", m."note", m."createdByName",
            to_char(m."createdAt", 'YYYY-MM-DD HH24:MI') AS "createdAt"
          FROM "inventory_stock_movements" m
          JOIN "inventory_items" i ON i."id" = m."itemId"
          ORDER BY m."date" DESC, m."id" DESC
          LIMIT ${INVENTORY_LIST_LIMIT}
        `

    return NextResponse.json(rows.map((row) => normalizeInventoryRow(row, MOVEMENT_NUMBER_KEYS)))
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat mutasi stok.')
  }
}

export async function POST(request: Request) {
  const guard = await guardInventory('mutate')
  if (!guard.ok) return guard.response

  try {
    const payload = parseInventoryMovementInput(await request.json().catch(() => ({})))
    if (!payload) {
      return NextResponse.json({ error: 'Data mutasi stok tidak valid.' }, { status: 400 })
    }

    const item = await prisma.$queryRaw<Array<{ id: number; code: string; name: string; unit: string; needsTracking: boolean }>>`
      SELECT "id", "code", "name", "unit", "needsTracking" FROM "inventory_items" WHERE "id" = ${payload.itemId} LIMIT 1
    `
    if (item.length === 0) {
      return NextResponse.json({ error: 'Barang tidak ditemukan.' }, { status: 404 })
    }

    const created = await prisma.$queryRaw<Array<{ id: number }>>`
      INSERT INTO "inventory_stock_movements"
        ("itemId", "type", "quantity", "date", "code", "partyName", "note", "createdById", "createdByName")
      VALUES
        (${payload.itemId}, ${payload.type}, ${payload.quantity}, ${payload.date}::date,
         ${payload.code}, ${payload.partyName}, ${payload.note}, ${guard.user.id}, ${guard.user.name})
      RETURNING "id"
    `

    // === Tracking per-unit untuk barang yang memerlukan tracking ===
    let createdDeployments: number[] = []
    let updatedDeployments: number[] = []

    if (item[0].needsTracking) {
      if (payload.type === 'IN') {
        // Stok Masuk: buat N unit baru di gudang (status GUDANG) dengan nomor inventory otomatis.
        const existingCountRow = await prisma.$queryRaw<Array<{ count: number }>>`
          SELECT COUNT(*)::int AS count FROM "inventory_deployments" WHERE "itemId" = ${payload.itemId}
        `
        const existingCount = Number(existingCountRow[0]?.count ?? 0)

        const insertValues: string[] = []
        const insertParams: unknown[] = []
        const logValues: string[] = []
        const logParams: unknown[] = []

        for (let i = 0; i < payload.quantity; i++) {
          const seq = existingCount + i + 1
          const inventoryNo = `${item[0].code}-${String(seq).padStart(4, '0')}`
          const baseIdx = insertParams.length
          insertValues.push(`($${baseIdx + 1}, $${baseIdx + 2}, $${baseIdx + 3}, $${baseIdx + 4}, $${baseIdx + 5})`)
          insertParams.push(payload.itemId, inventoryNo, 'GUDANG', payload.partyName, payload.note)
        }

        if (insertValues.length > 0) {
          const inserted = await prisma.$queryRawUnsafe<Array<{ id: number; inventoryNo: string }>>(`
            INSERT INTO "inventory_deployments"
              ("itemId", "inventoryNo", "status", "currentHolder", "notes")
            VALUES ${insertValues.join(', ')}
            RETURNING "id", "inventoryNo"
          `, ...insertParams)

          createdDeployments = inserted.map((d) => d.id)
          for (const dep of inserted) {
            const baseIdx = logParams.length
            logValues.push(`($${baseIdx + 1}, $${baseIdx + 2}, $${baseIdx + 3}, $${baseIdx + 4})`)
            logParams.push(dep.id, 'GUDANG', payload.partyName, payload.note || 'Unit masuk ke gudang.')
          }
          if (logValues.length > 0) {
            await prisma.$executeRawUnsafe(`
              INSERT INTO "inventory_deployment_logs"
                ("deploymentId", "status", "holder", "note")
              VALUES ${logValues.join(', ')}
            `, ...logParams)
          }
        }
      } else if (payload.type === 'OUT') {
        // Stok Keluar: transisi unit yang dipilih dari GUDANG → DALAM_PERJALANAN.
        const selectedNos = payload.inventoryNos ?? []
        if (selectedNos.length === 0) {
          return NextResponse.json(
            { error: 'Pilih minimal satu unit barang (No. Inventory) yang akan dikeluarkan.' },
            { status: 400 }
          )
        }
        // Jumlah unit yang dipilih harus sesuai dengan quantity yang diinput.
        if (selectedNos.length !== payload.quantity) {
          return NextResponse.json(
            { error: `Jumlah unit yang dipilih (${selectedNos.length}) tidak sama dengan jumlah keluar (${payload.quantity}).` },
            { status: 400 }
          )
        }

        // Validasi: semua nomor harus milik item ini dan berstatus GUDANG.
        const placeholders = selectedNos.map((_, idx) => `$${idx + 1}`).join(', ')
        const available = await prisma.$queryRawUnsafe<Array<{ id: number; inventoryNo: string; status: string }>>(`
          SELECT "id", "inventoryNo", "status" FROM "inventory_deployments"
          WHERE "itemId" = $${selectedNos.length + 1}
            AND LOWER("inventoryNo") IN (${placeholders})
        `, ...selectedNos.map((n) => n.toLowerCase()), payload.itemId)

        if (available.length !== selectedNos.length) {
          const foundNos = new Set(available.map((a) => a.inventoryNo.toLowerCase()))
          const missing = selectedNos.filter((n) => !foundNos.has(n.toLowerCase()))
          return NextResponse.json(
            { error: `Beberapa No. Inventory tidak ditemukan atau bukan barang ini: ${missing.join(', ')}` },
            { status: 400 }
          )
        }

        const notInWarehouse = available.filter((a) => a.status !== 'GUDANG')
        if (notInWarehouse.length > 0) {
          return NextResponse.json(
            { error: `Unit berikut tidak ada di gudang: ${notInWarehouse.map((a) => a.inventoryNo).join(', ')}` },
            { status: 400 }
          )
        }

        // Update status ke DALAM_PERJALANAN.
        const ids = available.map((a) => a.id)
        const idPlaceholders = ids.map((_, idx) => `$${idx + 1}`).join(', ')
        await prisma.$executeRawUnsafe(`
          UPDATE "inventory_deployments"
          SET "status" = 'DALAM_PERJALANAN',
              "currentHolder" = $${ids.length + 1},
              "notes" = $${ids.length + 2},
              "updatedAt" = CURRENT_TIMESTAMP
          WHERE "id" IN (${idPlaceholders})
        `, ...ids, payload.partyName, payload.note)

        updatedDeployments = ids

        // Catat log untuk setiap unit.
        const logValues: string[] = []
        const logParams: unknown[] = []
        for (const id of ids) {
          const baseIdx = logParams.length
          logValues.push(`($${baseIdx + 1}, $${baseIdx + 2}, $${baseIdx + 3}, $${baseIdx + 4})`)
          logParams.push(id, 'DALAM_PERJALANAN', payload.partyName, payload.note || 'Barang keluar dari gudang.')
        }
        if (logValues.length > 0) {
          await prisma.$executeRawUnsafe(`
            INSERT INTO "inventory_deployment_logs"
              ("deploymentId", "status", "holder", "note")
            VALUES ${logValues.join(', ')}
          `, ...logParams)
        }
      }
    }

    return NextResponse.json(
      { id: created[0].id, ...payload, createdDeployments, updatedDeployments },
      { status: 201 }
    )
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal menyimpan mutasi stok.')
  }
}
