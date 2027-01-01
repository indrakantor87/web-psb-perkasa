import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuAccess } from '@/lib/access-server'
import {
  getAnnualPlanBudgetSummary,
  getAnnualPlanConfig,
  getAnnualPlanRealization,
  listAnnualPlanDesa,
} from '@/lib/annual-plan-service'
import {
  getAnnualPlanDivisionMeta,
  isAnnualPlanDivision,
} from '@/lib/annual-plan-divisions'
import type { AnnualPlanKpiDirection } from '@/lib/annual-plan-divisions'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type MonitoringStatus = 'achieved' | 'warning' | 'below' | 'pending'

function resolveStatus(
  target: number,
  actual: number,
  isElapsed: boolean,
  direction: AnnualPlanKpiDirection
): MonitoringStatus {
  if (!isElapsed) return 'pending'
  if (target <= 0) return 'pending'
  // KPI "down" (mis. rasio isolir): makin kecil makin baik — capaian dibanding
  // batas maksimum target.
  if (direction === 'down') {
    if (actual <= target) return 'achieved'
    if (actual <= target * 1.2) return 'warning'
    return 'below'
  }
  if (actual >= target) return 'achieved'
  if (actual >= target * 0.8) return 'warning'
  return 'below'
}

export async function GET(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuAccess(session, 'annual-plan')
  if (accessError) return accessError

  const { searchParams } = new URL(request.url)
  const yearParam = Number(searchParams.get('year'))
  const year = Number.isFinite(yearParam) && yearParam > 2000 ? Math.trunc(yearParam) : new Date().getFullYear()
  const divisionParam = searchParams.get('division')
  const division = isAnnualPlanDivision(divisionParam) ? divisionParam : 'PENJUALAN'
  const meta = getAnnualPlanDivisionMeta(division)

  try {
    const [config, realization, desaRows, budget] = await Promise.all([
      getAnnualPlanConfig(year, division),
      getAnnualPlanRealization(year, division),
      division === 'PENJUALAN' ? listAnnualPlanDesa(year) : Promise.resolve([]),
      getAnnualPlanBudgetSummary(year, division),
    ])

    const actualByMonth = new Map(realization.map((row) => [row.month, row.count]))
    const targetByMonth = new Map(config.months.map((row) => [row.month, row.target]))
    const budgetByMonth = new Map(config.months.map((row) => [row.month, row.budget]))

    const now = new Date()
    const currentYear = Number(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', year: 'numeric' }).format(now)
    )
    const currentMonth = Number(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta', month: 'numeric' }).format(now)
    )

    const months = Array.from({ length: 12 }, (_, index) => {
      const month = index + 1
      const target = Number(targetByMonth.get(month) ?? 0)
      const budget = Number(budgetByMonth.get(month) ?? 0)
      const isElapsed = year < currentYear || (year === currentYear && month <= currentMonth)
      // Realisasi hanya bermakna untuk bulan yang sudah berjalan. Bulan yang belum
      // berjalan (termasuk seluruh bulan pada tahun yang belum dimulai) selalu 0,
      // sehingga tahun baru tidak menampilkan realisasi.
      const actual = isElapsed ? Number(actualByMonth.get(month) ?? 0) : 0
      return { month, target, actual, budget, status: resolveStatus(target, actual, isElapsed, meta.direction) }
    })

    const totalTarget = months.reduce((sum, row) => sum + row.target, 0)
    const totalActual = months.reduce((sum, row) => sum + row.actual, 0)
    const totalBudget = months.reduce((sum, row) => sum + row.budget, 0)
    // KPI "down" (makin kecil makin baik): capaian dibatasi maksimum 100% —
    // begitu realisasi ≤ target (di bawah batas maksimum) sudah dianggap penuh.
    const achievementPct =
      meta.direction === 'down'
        ? totalTarget > 0
          ? totalActual <= totalTarget
            ? 100
            : Math.round((totalTarget / totalActual) * 100)
          : 0
        : totalTarget > 0
          ? Math.round((totalActual / totalTarget) * 100)
          : 0
    const remainingTarget = Math.max(0, totalTarget - totalActual)
    const desaTargetTotal = desaRows.reduce(
      (sum, row) => sum + row.months.reduce((acc, item) => acc + (Number(item.target) || 0), 0),
      0
    )

    return NextResponse.json({
      year,
      division,
      meta: {
        label: meta.label,
        kpiLabel: meta.kpiLabel,
        unit: meta.unit,
        kpiHint: meta.kpiHint,
        direction: meta.direction,
      },
      annualTarget: config.annualTarget,
      annualBudget: config.annualBudget,
      months,
      totals: {
        target: totalTarget,
        actual: totalActual,
        budget: totalBudget,
        achievementPct,
        remainingTarget,
      },
      desa: {
        count: desaRows.length,
        targetTotal: desaTargetTotal,
      },
      // Realisasi anggaran (uang) terpisah dari KPI: rencana vs realisasi per
      // bulan & per program, beserta status serapan.
      budget,
    })
  } catch (error) {
    console.error('Failed to load annual plan monitoring:', error)
    return NextResponse.json({ error: 'Gagal memuat data monitoring rencana tahunan' }, { status: 500 })
  }
}
