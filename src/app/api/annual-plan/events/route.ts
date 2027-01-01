import { NextResponse } from 'next/server'
import { getSession } from '@/lib/auth'
import { ensureMenuAccess, ensureMenuMutation } from '@/lib/access-server'
import {
  deleteAnnualPlanEvent,
  listAnnualPlanEvents,
  saveAnnualPlanEvent,
  type AnnualPlanEventInput,
} from '@/lib/annual-plan-service'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

function resolveYear(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 2000 ? Math.trunc(parsed) : new Date().getFullYear()
}

function toNullableNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}

export async function GET(request: Request) {
  const session = await getSession()
  const accessError = ensureMenuAccess(session, 'annual-plan')
  if (accessError) return accessError

  const { searchParams } = new URL(request.url)
  const year = resolveYear(searchParams.get('year'))

  try {
    const data = await listAnnualPlanEvents(year)
    return NextResponse.json(data)
  } catch (error) {
    console.error('Failed to load annual plan events:', error)
    return NextResponse.json({ error: 'Gagal memuat data kalender event' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  const session = await getSession()
  const mutationError = ensureMenuMutation(session, 'annual-plan')
  if (mutationError) return mutationError

  try {
    const body = await request.json()
    const year = resolveYear(body?.year)
    const input: AnnualPlanEventInput = {
      id: body?.id ? Math.trunc(Number(body.id)) : null,
      year,
      no: Number(body?.no) || 0,
      bulan: toNullableNumber(body?.bulan),
      minggu: body?.minggu ?? null,
      kategori: body?.kategori ?? null,
      nama: String(body?.nama ?? ''),
      lokasi: body?.lokasi ?? null,
      tujuan: body?.tujuan ?? null,
      biaya: Number(body?.biaya) || 0,
      logistik: body?.logistik ?? null,
      targetLeads: Number(body?.targetLeads) || 0,
      targetClosing: Number(body?.targetClosing) || 0,
      realisasiLeads: Number(body?.realisasiLeads) || 0,
      realisasiClosing: Number(body?.realisasiClosing) || 0,
      pic: body?.pic ?? null,
      statusPersiapan: body?.statusPersiapan ?? null,
      tanggalEvent: body?.tanggalEvent ?? null,
      catatan: body?.catatan ?? null,
    }

    const saved = await saveAnnualPlanEvent(input)
    return NextResponse.json(saved)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Gagal menyimpan data event'
    console.error('Failed to save annual plan event:', error)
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
    return NextResponse.json({ error: 'ID event wajib diisi' }, { status: 400 })
  }

  try {
    await deleteAnnualPlanEvent(year, id)
    return NextResponse.json({ ok: true })
  } catch (error) {
    console.error('Failed to delete annual plan event:', error)
    return NextResponse.json({ error: 'Gagal menghapus data event' }, { status: 500 })
  }
}
