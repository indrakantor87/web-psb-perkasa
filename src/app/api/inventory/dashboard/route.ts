import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { guardInventory, inventoryErrorResponse } from '@/lib/inventory-api'
import { normalizeInventoryRow } from '@/lib/inventory'
import { JAKARTA_OFFSET_MS } from '@/lib/jakarta-time'

export const runtime = 'nodejs'

type KpiRow = {
  totalStock: number
  totalItems: number
  stockInThisMonth: number
  stockOutThisMonth: number
  stockInPrevMonth: number
  stockOutPrevMonth: number
  controlledCount: number
  lowStockCount: number
}

type DailyRow = { day: string; in: number; out: number }
type CategoryRow = { name: string | null; count: number }
type LowStockRow = {
  id: number
  code: string
  name: string
  unit: string
  stock: number
  minStock: number
}
type ActivityRow = {
  id: number
  type: string
  quantity: number
  date: string | null
  code: string
  partyName: string
  note: string
  createdAt: string
  itemName: string | null
  itemCode: string | null
  unit: string | null
}
type ConditionRow = { condition: string | null; count: number }
type DeploymentStatusRow = { status: string; count: number }

const KPI_NUMBER_KEYS = [
  'totalStock',
  'totalItems',
  'stockInThisMonth',
  'stockOutThisMonth',
  'stockInPrevMonth',
  'stockOutPrevMonth',
  'controlledCount',
  'lowStockCount',
] as const

function pad(n: number) {
  return String(n).padStart(2, '0')
}

/** Daftar rentang tanggal (YYYY-MM-DD) dari Jakarta hari ini mundur sebanyak `days` hari. */
function buildDateRange(days: number): string[] {
  const now = new Date(Date.now() + JAKARTA_OFFSET_MS)
  const result: string[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86400000)
    result.push(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`)
  }
  return result
}

function parseRange(value: string | null): 30 | 90 | 365 {
  if (value === '90') return 90
  if (value === '365') return 365
  return 30
}

function groupCondition(condition: string | null): 'Terkendali' | 'Dalam Perbaikan' | 'Hilang/Rusak' {
  const c = (condition ?? '').trim().toLowerCase()
  if (!c || ['baik', 'terkendali', 'normal', 'ok', 'baru', 'layak'].includes(c)) return 'Terkendali'
  if (c.includes('perbaik') || c.includes('maintenance') || c.includes('rusak ringan')) return 'Dalam Perbaikan'
  return 'Hilang/Rusak'
}

function lowStockStatus(stock: number, min: number): 'Kritis' | 'Perlu Restock' | 'Aman' {
  if (stock <= 0) return 'Kritis'
  if (stock < min) return stock <= min * 0.5 ? 'Kritis' : 'Perlu Restock'
  return 'Aman'
}

export async function GET(request: Request) {
  const guard = await guardInventory('read')
  if (!guard.ok) return guard.response

  const url = new URL(request.url)
  const range = parseRange(url.searchParams.get('range'))

  try {
    const kpiRows = await prisma.$queryRaw<KpiRow[]>`
      SELECT
        (SELECT COALESCE(SUM(CASE WHEN "type" = 'IN' THEN "quantity" ELSE -"quantity" END), 0)
           FROM "inventory_stock_movements")::int AS "totalStock",
        (SELECT COUNT(*) FROM "inventory_items")::int AS "totalItems",
        (SELECT COALESCE(SUM("quantity"), 0) FROM "inventory_stock_movements"
           WHERE "type" = 'IN' AND date_trunc('month', "date") = date_trunc('month', CURRENT_DATE))::int AS "stockInThisMonth",
        (SELECT COALESCE(SUM("quantity"), 0) FROM "inventory_stock_movements"
           WHERE "type" = 'OUT' AND date_trunc('month', "date") = date_trunc('month', CURRENT_DATE))::int AS "stockOutThisMonth",
        (SELECT COALESCE(SUM("quantity"), 0) FROM "inventory_stock_movements"
           WHERE "type" = 'IN' AND date_trunc('month', "date") = date_trunc('month', CURRENT_DATE - INTERVAL '1 month'))::int AS "stockInPrevMonth",
        (SELECT COALESCE(SUM("quantity"), 0) FROM "inventory_stock_movements"
           WHERE "type" = 'OUT' AND date_trunc('month', "date") = date_trunc('month', CURRENT_DATE - INTERVAL '1 month'))::int AS "stockOutPrevMonth",
        (SELECT COUNT(*) FROM "inventory_items" i
           WHERE COALESCE(LOWER(TRIM(i."condition")), '') IN ('', 'baik', 'terkendali', 'normal', 'ok', 'baru', 'layak'))::int AS "controlledCount",
        (SELECT COUNT(*) FROM (
            SELECT i."id", i."minStock",
              COALESCE(SUM(CASE WHEN m."type" = 'IN' THEN m."quantity"
                                WHEN m."type" = 'OUT' THEN -m."quantity" ELSE 0 END), 0) AS stock
            FROM "inventory_items" i
            LEFT JOIN "inventory_stock_movements" m ON m."itemId" = i."id"
            GROUP BY i."id"
         ) t WHERE t.stock < t."minStock")::int AS "lowStockCount"
    `
    const kpiRaw = normalizeInventoryRow(kpiRows[0] ?? {
      totalStock: 0,
      totalItems: 0,
      stockInThisMonth: 0,
      stockOutThisMonth: 0,
      stockInPrevMonth: 0,
      stockOutPrevMonth: 0,
      controlledCount: 0,
      lowStockCount: 0,
    }, KPI_NUMBER_KEYS)
    const kpi = {
      ...kpiRaw,
      controlledPercent:
        kpiRaw.totalItems > 0 ? (kpiRaw.controlledCount / kpiRaw.totalItems) * 100 : 0,
    }

    // Trend pergerakan: agregat harian IN/OUT dalam rentang.
    const days = buildDateRange(range)
    const startDay = days[0]
    const endDay = days[days.length - 1]
    const dailyRows = await prisma.$queryRaw<DailyRow[]>`
      SELECT
        TO_CHAR("date", 'YYYY-MM-DD') AS day,
        COALESCE(SUM(CASE WHEN "type" = 'IN' THEN "quantity" ELSE 0 END), 0)::int AS in,
        COALESCE(SUM(CASE WHEN "type" = 'OUT' THEN "quantity" ELSE 0 END), 0)::int AS out
      FROM "inventory_stock_movements"
      WHERE "date" >= ${startDay}::date AND "date" <= ${endDay}::date
      GROUP BY TO_CHAR("date", 'YYYY-MM-DD')
      ORDER BY day
    `
    const dailyMap = new Map(dailyRows.map((r) => [r.day, { in: Number(r.in), out: Number(r.out) }]))

    // Saldo awal sebelum rentang untuk menghitung saldo stok harian yang akurat.
    const startBalanceRows = await prisma.$queryRaw<{ balance: number }[]>`
      SELECT COALESCE(SUM(CASE WHEN "type" = 'IN' THEN "quantity" ELSE -"quantity" END), 0)::int AS balance
      FROM "inventory_stock_movements"
      WHERE "date" < ${startDay}::date
    `
    let runningBalance = Number(startBalanceRows[0]?.balance ?? 0)
    const trend = days.map((day) => {
      const entry = dailyMap.get(day)
      const inQty = entry?.in ?? 0
      const outQty = entry?.out ?? 0
      runningBalance += inQty - outQty
      return { date: day, in: inQty, out: outQty, balance: runningBalance }
    })

    // Kategori inventory (jumlah item per kategori).
    const categoryRows = await prisma.$queryRaw<CategoryRow[]>`
      SELECT c."name", COUNT(i."id")::int AS count
      FROM "inventory_items" i
      LEFT JOIN "inventory_categories" c ON c."id" = i."categoryId"
      GROUP BY c."name"
      ORDER BY count DESC
    `
    const totalCategoryItems = categoryRows.reduce((sum, r) => sum + Number(r.count), 0)
    const categories = categoryRows.map((r) => ({
      name: r.name ?? 'Tanpa Kategori',
      count: Number(r.count),
      percent: totalCategoryItems > 0 ? (Number(r.count) / totalCategoryItems) * 100 : 0,
    }))

    // Stok menipis.
    const lowStockRows = await prisma.$queryRaw<LowStockRow[]>`
      SELECT i."id", i."code", i."name", i."unit", i."minStock",
        COALESCE(SUM(CASE WHEN m."type" = 'IN' THEN m."quantity"
                          WHEN m."type" = 'OUT' THEN -m."quantity" ELSE 0 END), 0)::int AS stock
      FROM "inventory_items" i
      LEFT JOIN "inventory_stock_movements" m ON m."itemId" = i."id"
      GROUP BY i."id", i."code", i."name", i."unit", i."minStock"
      HAVING COALESCE(SUM(CASE WHEN m."type" = 'IN' THEN m."quantity"
                               WHEN m."type" = 'OUT' THEN -m."quantity" ELSE 0 END), 0) < i."minStock"
      ORDER BY stock ASC
      LIMIT 10
    `
    const lowStock = lowStockRows.map((r) => ({
      id: r.id,
      code: r.code,
      name: r.name,
      unit: r.unit,
      stock: Number(r.stock),
      minStock: Number(r.minStock),
      status: lowStockStatus(Number(r.stock), Number(r.minStock)),
    }))

    // Aktivitas terbaru.
    const activityRows = await prisma.$queryRaw<ActivityRow[]>`
      SELECT m."id", m."type", m."quantity", m."date", m."code", m."partyName", m."note", m."createdAt",
        i."name" AS "itemName", i."code" AS "itemCode", i."unit"
      FROM "inventory_stock_movements" m
      LEFT JOIN "inventory_items" i ON i."id" = m."itemId"
      ORDER BY m."createdAt" DESC
      LIMIT 10
    `
    const recentActivity = activityRows.map((r) => ({
      id: r.id,
      type: (r.type === 'IN' ? 'IN' : 'OUT') as 'IN' | 'OUT',
      itemName: r.itemName ?? '-',
      itemCode: r.itemCode ?? '',
      unit: r.unit ?? 'pcs',
      quantity: Number(r.quantity),
      date: r.date ?? '',
      partyName: r.partyName ?? '',
      note: r.note ?? '',
      createdAt: r.createdAt,
    }))

    // Status aset berdasarkan kondisi.
    const conditionRows = await prisma.$queryRaw<ConditionRow[]>`
      SELECT "condition", COUNT(*)::int AS count
      FROM "inventory_items"
      GROUP BY "condition"
    `
    const statusMap: Record<string, number> = {
      Terkendali: 0,
      'Dalam Perbaikan': 0,
      'Hilang/Rusak': 0,
    }
    for (const r of conditionRows) {
      statusMap[groupCondition(r.condition)] += Number(r.count)
    }
    const assetStatus = (['Terkendali', 'Dalam Perbaikan', 'Hilang/Rusak'] as const).map((status) => ({
      status,
      count: statusMap[status],
    }))

    // Tracking per-unit: jumlah deployment per status (hanya barang bertanda tracking).
    const deploymentStatusRows = await prisma.$queryRaw<DeploymentStatusRow[]>`
      SELECT d."status", COUNT(*)::int AS count
      FROM "inventory_deployments" d
      JOIN "inventory_items" i ON i."id" = d."itemId"
      WHERE i."needsTracking" = true
      GROUP BY d."status"
      ORDER BY count DESC
    `
    const DEPLOYMENT_STATUS_ORDER = [
      'GUDANG',
      'SIAP_KELUAR',
      'DALAM_PERJALANAN',
      'TERPASANG',
      'DALAM_PERBAIKAN',
      'DIPINJAM',
      'HILANG_RUSAK',
    ] as const
    const depStatusMap = new Map(deploymentStatusRows.map((r) => [r.status, Number(r.count)]))
    const tracking = DEPLOYMENT_STATUS_ORDER.map((status) => ({
      status,
      count: depStatusMap.get(status) ?? 0,
    }))
    const trackingTotal = tracking.reduce((sum, s) => sum + s.count, 0)

    return NextResponse.json({
      generatedAt: new Date().toISOString(),
      range,
      kpi,
      trend,
      categories,
      lowStock,
      recentActivity,
      assetStatus,
      tracking,
      trackingTotal,
    })
  } catch (error) {
    return inventoryErrorResponse(error, 'Gagal memuat dashboard inventory.')
  }
}
