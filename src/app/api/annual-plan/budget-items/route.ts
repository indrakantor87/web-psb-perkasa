import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuAccess, ensureMenuMutation } from '@/lib/access-server'
import {
  deleteAnnualPlanBudgetItem,
  isAnnualPlanDivision,
  listAnnualPlanBudgetItems,
  saveAnnualPlanBudgetItem,
  saveAnnualPlanBudgetRealisasi,
} from '@/lib/annual-plan-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function parseYear(value: unknown, fallback: number): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 2000 ? Math.trunc(parsed) : fallback
}

export async function GET(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuAccess(session, 'annual-plan')
  if (accessError) return accessError

  const { searchParams } = new URL(request.url)
  const year = parseYear(searchParams.get('year'), new Date().getFullYear())
  const divisionParam = searchParams.get('division')
  if (!isAnnualPlanDivision(divisionParam)) {
    return NextResponse.json({ error: 'Sub-divisi tidak valid' }, { status: 400 })
  }

  try {
    const items = await listAnnualPlanBudgetItems(year, divisionParam)
    const total = items.reduce((sum, item) => sum + item.total, 0)
    return NextResponse.json({ year, division: divisionParam, total, items })
  } catch (error) {
    console.error('Failed to load annual plan budget items:', error)
    return NextResponse.json({ error: 'Gagal memuat rincian anggaran' }, { status: 500 })
  }
}

type BudgetBody = {
  id?: number | null
  year?: number
  division?: unknown
  program?: unknown
  volume?: unknown
  months?: unknown
  actualVolume?: unknown
  actualMonths?: unknown
}

export async function POST(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  try {
    const body = (await request.json()) as BudgetBody
    const year = parseYear(body?.year, new Date().getFullYear())
    if (!isAnnualPlanDivision(body?.division)) {
      return NextResponse.json({ error: 'Sub-divisi tidak valid' }, { status: 400 })
    }
    const program = String(body?.program ?? '').trim()
    if (!program) {
      return NextResponse.json({ error: 'Nama program wajib diisi' }, { status: 400 })
    }

    // Simpan realisasi manual (volume + nominal Jan–Des) tanpa mengubah rencana.
    if (body?.actualVolume !== undefined || body?.actualMonths !== undefined) {
      await saveAnnualPlanBudgetRealisasi({
        year,
        division: body.division,
        program,
        actualVolume: body?.actualVolume === null || body?.actualVolume === undefined ? null : String(body.actualVolume),
        months: Array.isArray(body?.actualMonths) ? body.actualMonths : undefined,
      })
      return NextResponse.json({ ok: true })
    }

    const saved = await saveAnnualPlanBudgetItem({
      id: body?.id ? Math.trunc(Number(body.id)) : null,
      year,
      division: body.division,
      program,
      volume: body?.volume === null || body?.volume === undefined ? null : String(body.volume),
      months: Array.isArray(body?.months) ? body.months : undefined,
    })
    return NextResponse.json(saved)
  } catch (error) {
    console.error('Failed to save annual plan budget item:', error)
    return NextResponse.json({ error: 'Gagal menyimpan rincian anggaran' }, { status: 500 })
  }
}

export async function PUT(request: Request) {
  return POST(request)
}

export async function DELETE(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  const { searchParams } = new URL(request.url)
  const year = parseYear(searchParams.get('year'), new Date().getFullYear())
  const divisionParam = searchParams.get('division')
  const id = Number(searchParams.get('id'))
  if (!isAnnualPlanDivision(divisionParam)) {
    return NextResponse.json({ error: 'Sub-divisi tidak valid' }, { status: 400 })
  }
  if (!Number.isFinite(id) || id <= 0) {
    return NextResponse.json({ error: 'ID rincian tidak valid' }, { status: 400 })
  }

  try {
    await deleteAnnualPlanBudgetItem(year, divisionParam, Math.trunc(id))
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Failed to delete annual plan budget item:', error)
    return NextResponse.json({ error: 'Gagal menghapus rincian anggaran' }, { status: 500 })
  }
}
