import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuAccess, ensureMenuMutation } from '@/lib/access-server'
import {
  deleteAnnualPlanBillboard,
  listAnnualPlanBillboards,
  saveAnnualPlanBillboard,
  type AnnualPlanBillboardInput,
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
    const data = await listAnnualPlanBillboards(year)
    return NextResponse.json(data)
  } catch (error) {
    console.error('Failed to load annual plan billboards:', error)
    return NextResponse.json({ error: 'Gagal memuat data baliho' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  try {
    const body = await request.json()
    const year = resolveYear(body?.year)
    const input: AnnualPlanBillboardInput = {
      id: body?.id ? Math.trunc(Number(body.id)) : null,
      year,
      no: Number(body?.no) || 0,
      kode: body?.kode ?? null,
      kecamatan: body?.kecamatan ?? null,
      desa: body?.desa ?? null,
      lokasi: body?.lokasi ?? null,
      jenisMedia: body?.jenisMedia ?? null,
      tujuan: body?.tujuan ?? null,
      jadwalPasang: body?.jadwalPasang ?? null,
      durasi: body?.durasi ?? null,
      statusPerijinan: body?.statusPerijinan ?? null,
      estimasiBiaya: Number(body?.estimasiBiaya) || 0,
      statusPemasangan: body?.statusPemasangan ?? null,
      catatan: body?.catatan ?? null,
    }

    const saved = await saveAnnualPlanBillboard(input)
    return NextResponse.json(saved)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menyimpan data baliho'
    console.error('Failed to save annual plan billboard:', error)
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
    return NextResponse.json({ error: 'ID baliho wajib diisi' }, { status: 400 })
  }

  try {
    await deleteAnnualPlanBillboard(year, id)
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Failed to delete annual plan billboard:', error)
    return NextResponse.json({ error: 'Gagal menghapus data baliho' }, { status: 500 })
  }
}
