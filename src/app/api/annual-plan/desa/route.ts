import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuAccess, ensureMenuMutation } from '@/lib/access-server'
import {
  deleteAnnualPlanDesa,
  listAnnualPlanDesa,
  saveAnnualPlanDesa,
  type AnnualPlanDesaInput,
} from '@/lib/annual-plan-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function resolveYear(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 2000 ? Math.trunc(parsed) : new Date().getFullYear()
}

export async function GET(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuAccess(session, 'annual-plan')
  if (accessError) return accessError

  const { searchParams } = new URL(request.url)
  const year = resolveYear(searchParams.get('year'))

  try {
    const data = await listAnnualPlanDesa(year)
    return NextResponse.json(data)
  } catch (error) {
    console.error('Failed to load annual plan desa:', error)
    return NextResponse.json({ error: 'Gagal memuat data peta target desa' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  try {
    const body = await request.json()
    const year = resolveYear(body?.year)
    const input: AnnualPlanDesaInput = {
      id: body?.id ? Math.trunc(Number(body.id)) : null,
      year,
      kecamatan: String(body?.kecamatan ?? ''),
      namaDesa: String(body?.namaDesa ?? ''),
      statusArea: body?.statusArea ?? null,
      statusPerijinan: body?.statusPerijinan ?? null,
      picPerijinan: body?.picPerijinan ?? null,
      deadlineIjin: body?.deadlineIjin ?? null,
      statusJaringan: body?.statusJaringan ?? null,
      targetOpenMonth:
        body?.targetOpenMonth === undefined || body?.targetOpenMonth === null || body?.targetOpenMonth === ''
          ? null
          : Number(body.targetOpenMonth),
      estimasiPotensiKK: Number(body?.estimasiPotensiKK) || 0,
      catatan: body?.catatan ?? null,
      latitude: body?.latitude === undefined || body?.latitude === null || body?.latitude === ''
        ? null
        : Number(body.latitude),
      longitude: body?.longitude === undefined || body?.longitude === null || body?.longitude === ''
        ? null
        : Number(body.longitude),
      months: Array.isArray(body?.months) ? body.months : undefined,
    }

    const saved = await saveAnnualPlanDesa(input)
    return NextResponse.json(saved)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menyimpan data desa'
    console.error('Failed to save annual plan desa:', error)
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

export async function DELETE(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  const { searchParams } = new URL(request.url)
  const id = Math.trunc(Number(searchParams.get('id')))
  const year = resolveYear(searchParams.get('year'))
  if (!id) {
    return NextResponse.json({ error: 'ID desa wajib diisi' }, { status: 400 })
  }

  try {
    await deleteAnnualPlanDesa(year, id)
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Failed to delete annual plan desa:', error)
    return NextResponse.json({ error: 'Gagal menghapus data desa' }, { status: 500 })
  }
}
