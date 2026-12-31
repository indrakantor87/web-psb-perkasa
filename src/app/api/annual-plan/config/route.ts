import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuAccess, ensureMenuMutation } from '@/lib/access-server'
import {
  getAnnualPlanConfig,
  isAnnualPlanDivision,
  saveAnnualPlanConfig,
} from '@/lib/annual-plan-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuAccess(session, 'annual-plan')
  if (accessError) return accessError

  const { searchParams } = new URL(request.url)
  const parsedYear = Number(searchParams.get('year'))
  const year = Number.isFinite(parsedYear) && parsedYear > 2000 ? Math.trunc(parsedYear) : new Date().getFullYear()
  const divisionParam = searchParams.get('division')
  const division = isAnnualPlanDivision(divisionParam) ? divisionParam : 'PENJUALAN'

  try {
    const data = await getAnnualPlanConfig(year, division)
    return NextResponse.json(data)
  } catch (error) {
    console.error('Failed to load annual plan config:', error)
    return NextResponse.json({ error: 'Gagal memuat konfigurasi rencana tahunan' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  try {
    const body = await request.json()
    const year = Number(body?.year)
    if (!Number.isFinite(year) || year <= 2000) {
      return NextResponse.json({ error: 'Tahun wajib diisi' }, { status: 400 })
    }
    if (!isAnnualPlanDivision(body?.division)) {
      return NextResponse.json({ error: 'Sub-divisi tidak valid' }, { status: 400 })
    }

    const saved = await saveAnnualPlanConfig({
      year: Math.trunc(year),
      division: body.division,
      annualTarget: Number(body?.annualTarget) || 0,
      annualBudget: Number(body?.annualBudget) || 0,
      note: body?.note ?? null,
      months: Array.isArray(body?.months) ? body.months : undefined,
    })
    return NextResponse.json(saved)
  } catch (error) {
    console.error('Failed to save annual plan config:', error)
    return NextResponse.json({ error: 'Gagal menyimpan konfigurasi rencana tahunan' }, { status: 500 })
  }
}
