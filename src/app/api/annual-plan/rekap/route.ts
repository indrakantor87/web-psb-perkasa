import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuAccess } from '@/lib/access-server'
import { getAnnualPlanBudgetRekap } from '@/lib/annual-plan-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuAccess(session, 'annual-plan')
  if (accessError) return accessError

  const { searchParams } = new URL(request.url)
  const yearParam = Number(searchParams.get('year'))
  const year =
    Number.isFinite(yearParam) && yearParam > 2000 ? Math.trunc(yearParam) : new Date().getFullYear()

  try {
    const data = await getAnnualPlanBudgetRekap(year)
    return NextResponse.json(data)
  } catch (error) {
    console.error('Failed to load annual plan budget rekap:', error)
    return NextResponse.json({ error: 'Gagal memuat rekap anggaran' }, { status: 500 })
  }
}
